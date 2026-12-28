import Foundation
import RoomPlan
import simd

/// Turns RoomPlan's rooms into the plain shapes in src/home/types.ts.
/// On the plan, x and y are ARKit's x and z, in meters.
enum RoomData {
  private static func point(_ p: SIMD3<Float>) -> [String: Double] { ["x": Double(p.x), "y": Double(p.z)] }

  private static func ends(_ s: CapturedRoom.Surface, _ shift: simd_float4x4) -> (SIMD3<Float>, SIMD3<Float>) {
    let c = (shift * s.transform).columns
    let center = SIMD3(c.3.x, c.3.y, c.3.z)
    let along = SIMD3(c.0.x, c.0.y, c.0.z) * (s.dimensions.x / 2)
    return (center - along, center + along)
  }

  /// False when RoomPlan left a size or position undefined, so it can't be drawn or measured.
  static func usable(_ transform: simd_float4x4, _ size: SIMD3<Float>) -> Bool {
    let c = transform.columns
    let sum = c.0 + c.1 + c.2 + c.3
    return (sum.x + sum.y + sum.z + sum.w + size.x + size.y + size.z).isFinite
  }

  static func walls(_ room: CapturedRoom) -> [CapturedRoom.Surface] {
    room.walls.filter { usable($0.transform, $0.dimensions) }
  }

  private static func floor(_ room: CapturedRoom, _ shift: simd_float4x4) -> [[String: Double]] {
    guard let floor = room.floors.filter({ usable($0.transform, $0.dimensions) }).max(by: { $0.dimensions.x * $0.dimensions.y < $1.dimensions.x * $1.dimensions.y })
    else { return [] }
    var corners = floor.polygonCorners.filter { ($0.x + $0.y + $0.z).isFinite }
    if corners.count < 3 {
      let (w, d) = (floor.dimensions.x / 2, floor.dimensions.y / 2)
      corners = [[-w, -d, 0], [w, -d, 0], [w, d, 0], [-w, d, 0]]
    }
    return corners.map {
      let p = shift * floor.transform * SIMD4<Float>($0, 1)
      return point(SIMD3(p.x, p.y, p.z))
    }
  }

  static func label(_ room: CapturedRoom) -> String? {
    let label = room.sections.first { $0.label != .unidentified }?.label
    return label.map { "\($0)" }
  }

  /// `shift` puts the room in the home's coordinates. See Origin.swift.
  static func scan(_ room: CapturedRoom, id: String, date: Date, shift: simd_float4x4 = matrix_identity_float4x4) -> [String: Any] {
    let openings = (room.doors.map { ($0, "door") } + room.windows.map { ($0, "window") } + room.openings.map { ($0, "opening") })
      .filter { usable($0.0.transform, $0.0.dimensions) }
    var result: [String: Any] = [
      "id": id,
      "date": ISO8601DateFormatter().string(from: date),
      "story": room.story,
      "floor": floor(room, shift),
      "walls": walls(room).map { wall -> [String: Any] in
        let (a, b) = ends(wall, shift)
        return [
          "id": wall.identifier.uuidString, "a": point(a), "b": point(b),
          "base": Double((shift * wall.transform).columns.3.y - wall.dimensions.y / 2), "height": Double(wall.dimensions.y),
        ]
      },
      "openings": openings.map { surface, kind -> [String: Any] in
        let (a, b) = ends(surface, shift)
        let middle = (shift * surface.transform).columns.3.y
        var item: [String: Any] = [
          "id": surface.identifier.uuidString, "kind": kind, "a": point(a), "b": point(b),
          "bottom": Double(middle - surface.dimensions.y / 2), "top": Double(middle + surface.dimensions.y / 2),
        ]
        item["wall"] = surface.parentIdentifier?.uuidString
        return item
      },
      "things": room.objects.filter { usable($0.transform, $0.dimensions) }.map { object -> [String: Any] in
        let c = (shift * object.transform).columns
        return [
          "id": object.identifier.uuidString, "kind": "\(object.category)",
          "center": point(SIMD3(c.3.x, c.3.y, c.3.z)),
          "width": Double(object.dimensions.x), "depth": Double(object.dimensions.z), "height": Double(object.dimensions.y),
          "base": Double(c.3.y - object.dimensions.y / 2), "angle": Double(atan2(c.0.z, c.0.x)),
        ]
      },
    ]
    result["label"] = label(room)
    return result
  }

  static func read(_ url: URL) throws -> CapturedRoom {
    try Files.read(CapturedRoom.self, from: url)
  }

  /// Apple's own joining step. The answer is keyed by scan, and nil when there is nothing to join.
  static func merge(space: String, scans: [String]) async throws -> [String: Any]? {
    guard scans.count > 1 else { return nil }
    // Apple expects all rooms in the same coordinates. Scans that began at another zero point can't be joined this way.
    let origins = Origins.of(space)
    let shift = origins[scans[0]]
    guard scans.allSatisfy({ simd_almost_equal_elements(origins[$0], shift, 0.001) }) else {
      Files.note("Rooms not joined by Apple: they have different zero points")
      return nil
    }
    let rooms = try scans.map { try read(Files.file(space, "\($0).json")) }
    let joined = try await StructureBuilder(options: [.beautifyObjects]).capturedStructure(from: rooms)
    do {
      try Files.write(joined, to: Files.file(space, "joined.json"))
    } catch {
      Files.note("Joined file not saved: \(error)")
    }
    var result: [String: Any] = [:]
    for (i, scan) in scans.enumerated() {
      let same = joined.rooms.first { $0.identifier == rooms[i].identifier }
      guard let room = same ?? (joined.rooms.count == rooms.count ? joined.rooms[i] : nil) else { continue }
      result[scan] = self.scan(room, id: scan, date: Date(), shift: shift)
    }
    Files.note("Joined \(result.count) of \(scans.count) rooms")
    return result
  }

  /// Copies one scan from the first phone test into a space. The original stays as it is.
  static func importOld(_ name: String, into space: String) throws -> [[String: Any]] {
    let folder = try Files.old(name)
    let files = Files.names(in: folder)
    var result: [[String: Any]] = []
    for number in 1..<100 {
      let file = "room-\(number).json"
      guard files.contains(file) else { continue }
      let from = folder.appendingPathComponent(file)
      guard let room = try? read(from) else { continue }
      for part in [file, "room-\(number)-raw.json"] where files.contains(part) {
        let to = try Files.file(space, part)
        if !FileManager.default.fileExists(atPath: to.path) {
          try FileManager.default.copyItem(at: folder.appendingPathComponent(part), to: to)
        }
      }
      if files.contains("room-\(number).worldmap") {
        let to = try Files.file(space, "place.worldmap")
        try? FileManager.default.removeItem(at: to)
        try FileManager.default.copyItem(at: folder.appendingPathComponent("room-\(number).worldmap"), to: to)
      }
      let made = (try? FileManager.default.attributesOfItem(atPath: from.path)[.modificationDate]) as? Date
      result.append(scan(room, id: "room-\(number)", date: made ?? Date()))
    }
    return result
  }
}

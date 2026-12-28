import Foundation
import simd

// Run with: npm run test:coverage
func check(_ ok: Bool, _ name: String) {
  print(ok ? "✔ \(name)" : "✖ \(name)")
  if !ok { exit(1) }
}
let x = SIMD3<Float>(1, 0, 0), z = SIMD3<Float>(0, 0, 1)
let room = [
  Coverage.Wall(center: [0, 0, -2], along: x, width: 4, height: 2.6),
  Coverage.Wall(center: [2, 0, 0], along: z, width: 4, height: 2.6),
  Coverage.Wall(center: [0, 0, 2], along: -x, width: 4, height: 2.6),
  Coverage.Wall(center: [-2, 0, 0], along: -z, width: 4, height: 2.6),
]
/// Standing in the middle, turned right by `degrees`, 60 by 75 degree view.
func look(_ degrees: Float, depth: Float? = nil, at position: SIMD3<Float> = .zero) -> Coverage.Look {
  var camera = simd_float4x4(simd_quatf(angle: -degrees * .pi / 180, axis: [0, 1, 0]))
  camera.columns.3 = SIMD4(position, 1)
  return Coverage.Look(camera: camera, focal: [130, 130], middle: [100, 100], size: [200, 200],
                       depth: depth.map { Array(repeating: $0, count: 40000) })
}
var c = Coverage()
let first = c.update(walls: room, look: look(0))
check(first.share > 0.15 && first.share < 0.45, "one look covers about one wall (\(first.share))")
check(!first.covered && !first.patches.isEmpty, "the rest is still shaded")
var last = first
for angle in stride(from: Float(0), to: 360, by: 30) { last = c.update(walls: room, look: look(angle)) }
check(last.covered && last.share > 0.97, "turning all the way round covers the room (\(last.share))")

c = Coverage()
let three = Array(room.prefix(3))
for angle in stride(from: Float(0), to: 360, by: 30) { last = c.update(walls: three, look: look(angle)) }
check(!last.covered, "a room with a missing wall is not covered")
check(Coverage.gaps(three).count == 1 && abs(Coverage.gaps(three)[0].width - 4) < 0.01, "the missing wall is shaded")
check(Coverage.gaps(room).isEmpty, "a closed room has no gaps")
check(c.update(walls: Array(room.prefix(1)), look: nil).share < 0.4, "one wall alone is never nearly done")

c = Coverage()
check(c.update(walls: room, look: look(0, depth: 0.5)).share == 0, "a wall hidden by something close is not covered")
c = Coverage()
check(c.update(walls: room, look: look(0, depth: 1.4)).share > 0.1, "furniture against the wall is fine")
c = Coverage()
c.remember(look(0, depth: 2))
check(c.update(walls: room, look: nil).share > 0.1, "what was seen before the wall was found still counts")

// Guidance. A patch is given by its bearing from the middle of the room, turning right.
func patch(_ degrees: Float, up: Float = 0, missing: Bool = false) -> Coverage.Patch {
  let r = degrees * .pi / 180
  return .init(center: [2 * sin(r), up, -2 * cos(r)], side: x, up: x, missing: missing)
}
var g = Guide()
var aim = g.next([patch(90)], walls: 4, camera: look(0).camera)
check(aim.kind == "turn" && abs(aim.turn - 90) < 1, "point right")
g = Guide()
aim = g.next([patch(-90)], walls: 4, camera: look(0).camera)
check(aim.kind == "turn" && abs(aim.turn + 90) < 1, "point left")
g = Guide()
aim = g.next([patch(0, up: 2)], walls: 4, camera: look(0).camera)
check(aim.kind == "tilt" && aim.tilt > 40, "point up")
g = Guide()
aim = g.next([patch(90, missing: true)], walls: 3, camera: look(0).camera)
check(aim.missing, "say that a wall is missing")
check(g.next([patch(90, missing: true)], walls: 3, camera: look(85).camera).kind == "walk", "walk when facing it")
g = Guide()
_ = g.next([patch(80)], walls: 4, camera: look(0).camera)
aim = g.next([patch(140), patch(30)], walls: 4, camera: look(80).camera)
check(aim.turn > 0, "keep turning the same way")
g = Guide()
var kinds: [String] = []
for _ in 0...Guide.patience + 2 { kinds.append(g.next([patch(0)], walls: 4, camera: look(0).camera).kind) }
check(kinds.first == "walk" && kinds.last == "stuck", "give up on a place that can't be seen")
g = Guide()
var turned: Float = 0
var turns = 0
repeat {
  aim = g.next([], walls: 1, camera: look(turned).camera)
  if aim.kind == "turn" { check(aim.turn > 0, "look round at \(Int(turned))"); turned += 30; turns += 1 }
} while aim.kind == "turn" && turns < 20
check(aim.kind == "wall" && turns == 11, "look all the way round once, one way (\(turns) turns)")
g = Guide()
for degrees in [Float(0), -30, -60] { aim = g.next([], walls: 1, camera: look(degrees).camera) }
check(aim.turn < 0, "follow the person if they go left")
g = Guide()
c = Coverage()
turned = 0
turns = 0
var result = c.update(walls: room, look: look(0))
while !result.covered && turns < 60 {
  aim = g.next(result.patches, walls: 4, camera: look(turned).camera)
  turned += max(-20, min(20, aim.turn))
  result = c.update(walls: room, look: look(turned))
  turns += 1
}
check(result.covered && turned > 200 && turned < 400, "following the arrow covers a room in one circle (\(Int(turned)) degrees)")

// A room with an undefined number must still be saved, and come back the same.
struct Odd: Codable { var place: SIMD3<Float>; var sizes: [Double] }
let odd = Odd(place: [1, .nan, .infinity], sizes: [2, -.infinity])
check((try? JSONEncoder().encode(odd)) == nil, "plain JSON refuses undefined numbers")
let file = FileManager.default.temporaryDirectory.appendingPathComponent("homeos-odd.json")
try Files.write(odd, to: file)
let back = try Files.read(Odd.self, from: file)
check(back.place.x == 1 && back.place.y.isNaN && back.place.z == .infinity && back.sizes == odd.sizes, "undefined numbers are saved and read back")
try FileManager.default.removeItem(at: file)

// Whole house. The person stands in the room behind the back wall, so the first room is out of sight.
let beyond = SIMD3<Float>(0, 0, -4)
let unseen = [Coverage.Patch(center: [0, 0, 2], side: [0.1, 0, 0], up: [0, 0.1, 0]), Coverage.Patch(center: [0, 0, -2.1], side: [0.1, 0, 0], up: [0, 0.1, 0])]
check(Coverage.inSight(unseen, walls: room, from: beyond).map(\.center.z) == [-2.1], "nothing behind a wall is pointed at")
check(Coverage.inSight(unseen, walls: Array(room.dropFirst()), from: beyond).count == 2, "without that wall it is in sight")
g = Guide()
check(g.next([], walls: 4, camera: look(0, at: beyond).camera, hidden: true).kind == "stuck", "all in sight is seen, so walk on")

// RoomPlan moves the zero point when a scan begins.
func pose(_ x: Float, _ y: Float, _ z: Float, turn: Float = 0, tilt: Float = 0.3) -> simd_float4x4 {
  var m = simd_float4x4(simd_quatf(angle: turn, axis: [0, 1, 0]) * simd_quatf(angle: -tilt, axis: [1, 0, 0]))
  m.columns.3 = [x, y, z, 1]
  return m
}
func apart(_ a: simd_float4x4, _ b: simd_float4x4) -> Float { simd_distance(a.columns.3, b.columns.3) + simd_distance(a.columns.2, b.columns.2) }
let step = 1.0 / 60
for turned in [Float(0), 1.2, -2.5] {
  for gap in [step, 0.4] {
    // The phone walks at 1 m/s through the restart. `zero` is where the new zero point lies in the old coordinates.
    func real(_ t: Double) -> simd_float4x4 { pose(-12.75 + Float(t), 0.1, 6.93, turn: 2, tilt: 0.3) }
    let zero = pose(-12.75, 0.1, 6.93, turn: turned, tilt: 0)
    var origin = Origin()
    origin.begin(camera: real(0), time: 0)
    var moves = 0
    var t = gap
    while t < 3 {
      if origin.follow(zero.inverse * real(t), time: t) != nil { moves += 1 }
      t += step
    }
    let off = apart(origin.shift * (zero.inverse * real(3)), real(3))
    check(moves == 1 && off < Float(gap) + 0.02, "zero point moved, turned \(turned), gap \(gap): off by \(off)")
    // A second restart, from the coordinates of the first.
    let next = pose(3, 0, 1, turn: turned, tilt: 0)
    let still = zero.inverse * real(3)
    origin.begin(camera: still, time: 10)
    _ = origin.follow(next.inverse * still, time: 10 + gap)
    if simd_length(SIMD2((next.inverse * still).columns.3.x, (next.inverse * still).columns.3.z)) > 0.3 {
      check(apart(origin.shift * next.inverse * still, real(3)) < Float(gap) + 0.02, "shifts add up")
    }
  }
}
var calm = Origin()
calm.begin(camera: pose(4, 0, 4), time: 0)
check((1...600).allSatisfy { calm.follow(pose(4 + Float($0) * 0.03, 0, 4, turn: Float($0) * 0.05), time: Double($0) * step) == nil }, "walking and turning fast is not a jump")
var fresh = Origin()
fresh.begin(camera: nil, time: 0)
check(fresh.follow(pose(3, 0, 0), time: 1) == nil, "the first scan sets the zero point")
var kept = Origins()
kept["a"] = pose(1, 2, 3, turn: 1)
check(apart(try JSONDecoder().decode(Origins.self, from: JSONEncoder().encode(kept))["a"], pose(1, 2, 3, turn: 1)) < 0.001, "shifts are saved and read back")
check(kept["old"] == matrix_identity_float4x4, "older scans have no shift")

// Looking at the 3D model: what is under a finger stays under it.
for tilt in [Float(0.5), 0.82, 1.5] {
  for zoom in [Float(0.8), 1, 1.8] {
    var view = Look(turn: 0.7, tilt: tilt, far: 20, at: [0.5, -1], whole: 20, size: [40, 40])
    let (from, to) = (SIMD2<Float>(0.05, -0.04), SIMD2<Float>(-0.03, 0.06))
    let held = view.spot(from)
    view.hold(from: from, to: to, spread: zoom, twist: 0.4)
    check(simd_distance(held, view.spot(to)) < 0.01, "two fingers keep hold of the floor, tilt \(tilt), zoom \(zoom)")
  }
}
// Seen from right above, twisting clockwise turns the model clockwise: both fingers keep their spots.
var above = Look(turn: 0.3, tilt: 1.55, far: 20, whole: 20, size: [40, 40])
let (one, other) = (SIMD2<Float>(-0.06, 0), SIMD2<Float>(0.06, 0))
let spots = (above.spot(one), above.spot(other))
above.hold(from: .zero, to: .zero, twist: 0.5)
func clockwise(_ p: SIMD2<Float>) -> SIMD2<Float> { SIMD2(p.x * cos(0.5) + p.y * sin(0.5), p.y * cos(0.5) - p.x * sin(0.5)) }
check(simd_distance(above.spot(clockwise(one)), spots.0) < 0.05 && simd_distance(above.spot(clockwise(other)), spots.1) < 0.05, "a twist turns the model with the fingers")
var table = Look(whole: 10)
let near = table.spot([0, -0.1])
table.spin(right: 20, down: 0)
let right = SIMD2<Float>(cos(table.turn), -sin(table.turn))
check(simd_dot(near - table.spot([0, -0.1]), right) > 0, "dragging right brings the near side to the right")
for _ in 0..<50 { table.hold(from: .zero, to: [0.1, 0.1], spread: 1.3) }
check(abs(table.at.x) <= 5 && abs(table.at.y) <= 5 && table.far >= 2.5, "the model can't be lost")

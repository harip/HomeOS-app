import Foundation

/// Everything the app keeps, under Documents:
///   spaces/<space>/space.json      names, rooms, typed sizes and designs
///   spaces/<space>/<scan>.json     one room exactly as RoomPlan made it, never changed
///   spaces/<space>/<scan>-raw.json the raw capture, which can be processed again
///   spaces/<space>/place.worldmap  lets a later scan line up with these rooms
///   spaces/<space>/origins.json   where each scan's zero point lies in the home, see Origin.swift
///   scans/                         scans from the first phone test, read once, and deleted with their copy
///   log.txt
///   walks/<space>--<id>.jsonl      what the scanner told the app during a scan, see src/home/recording.ts
enum Files {
  static let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
  static let spaces = documents.appendingPathComponent("spaces", isDirectory: true)
  static let oldScans = documents.appendingPathComponent("scans", isDirectory: true)
  private static let exports = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent("export", isDirectory: true)
  static let log = documents.appendingPathComponent("log.txt")
  static let walks = documents.appendingPathComponent("walks", isDirectory: true)
  private static let walksToKeep = 12

  private static func safe(_ name: String) throws -> String {
    guard !name.isEmpty, !name.hasPrefix("."), !name.contains("/") else {
      throw CocoaError(.fileReadInvalidFileName)
    }
    return name
  }

  static func space(_ id: String) throws -> URL {
    let folder = spaces.appendingPathComponent(try safe(id), isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder
  }

  static func file(_ space: String, _ name: String) throws -> URL {
    try self.space(space).appendingPathComponent(try safe(name))
  }

  static func old(_ scan: String) throws -> URL {
    oldScans.appendingPathComponent(try safe(scan), isDirectory: true)
  }

  /// Deletes a space for good. A copy of an old scan goes with its original, or it would come back.
  static func delete(space id: String) throws {
    if id.hasPrefix("old-") { try remove(old(String(id.dropFirst(4)))) }
    try remove(spaces.appendingPathComponent(try safe(id), isDirectory: true))
    for name in names(in: walks) where name.hasPrefix("\(id)--") { try remove(walks.appendingPathComponent(name)) }
    clearExports()
    note("Deleted a space")
  }

  /// Deletes these scans of a space for good. The rest of the space stays.
  static func delete(scans: [String], in id: String) throws {
    var folders = [spaces.appendingPathComponent(try safe(id), isDirectory: true)]
    if id.hasPrefix("old-") { folders.append(try old(String(id.dropFirst(4)))) }
    for folder in folders {
      for scan in scans {
        for name in ["\(scan).json", "\(scan)-raw.json"] { try remove(folder.appendingPathComponent(try safe(name))) }
      }
      try remove(folder.appendingPathComponent("joined.json"))
    }
    clearExports()
    note("Deleted \(scans.count) scans")
  }

  private static func remove(_ url: URL) throws {
    if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
  }

  /// Files made for sharing may show what was just deleted.
  private static func clearExports() { try? remove(exports) }

  static func names(in folder: URL) -> [String] {
    ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).filter { !$0.hasPrefix(".") }.sorted()
  }

  /// RoomPlan sometimes leaves a number undefined, which plain JSON refuses. Those are kept as words,
  /// so one odd value can't cost a whole room. `read` turns them back.
  static func write<T: Encodable>(_ value: T, to url: URL) throws {
    let encoder = JSONEncoder()
    encoder.nonConformingFloatEncodingStrategy = .convertToString(positiveInfinity: "inf", negativeInfinity: "-inf", nan: "nan")
    try encoder.encode(value).write(to: url, options: .atomic)
  }

  static func read<T: Decodable>(_ type: T.Type, from url: URL) throws -> T {
    let decoder = JSONDecoder()
    decoder.nonConformingFloatDecodingStrategy = .convertFromString(positiveInfinity: "inf", negativeInfinity: "-inf", nan: "nan")
    return try decoder.decode(type, from: Data(contentsOf: url))
  }

  /// A new file to share. The system clears this folder when it needs room.
  static func export(_ name: String) throws -> URL {
    let folder = exports
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let clean = name.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
    let url = folder.appendingPathComponent(try safe(clean))
    try? FileManager.default.removeItem(at: url)
    return url
  }

  /// Adds to the recording of a walk. Only the newest recordings are kept.
  static func record(_ name: String, _ text: String) throws {
    let url = walks.appendingPathComponent(try safe(name) + ".jsonl")
    if let handle = try? FileHandle(forWritingTo: url) {
      defer { try? handle.close() }
      _ = try handle.seekToEnd()
      try handle.write(contentsOf: Data(text.utf8))
      return
    }
    try FileManager.default.createDirectory(at: walks, withIntermediateDirectories: true)
    try Data(text.utf8).write(to: url)
    for old in recordings().dropFirst(walksToKeep) { try remove(old) }
  }

  /// Newest first.
  private static func recordings() -> [URL] {
    names(in: walks).map { walks.appendingPathComponent($0) }.sorted { made($0) > made($1) }
  }
  private static func made(_ url: URL) -> Date {
    (try? url.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast
  }

  /// One file to share: the log, then the newest recordings.
  static func report() throws -> URL {
    let url = try export("HomeOS scan report.txt")
    var all = (try? Data(contentsOf: log)) ?? Data()
    for walk in recordings().prefix(6).reversed() {
      all.append(Data("=== RECORDING \(walk.deletingPathExtension().lastPathComponent) ===\n".utf8))
      all.append((try? Data(contentsOf: walk)) ?? Data())
    }
    try all.write(to: url, options: .atomic)
    return url
  }

  /// A plain log that survives a crash.
  static func note(_ message: String) {
    let heat = ["normal", "warm", "hot", "critical"][min(ProcessInfo.processInfo.thermalState.rawValue, 3)]
    let line = Data("\(ISO8601DateFormatter().string(from: Date())) [\(heat)] \(message)\n".utf8)
    if let handle = try? FileHandle(forWritingTo: log) {
      defer { try? handle.close() }
      _ = try? handle.seekToEnd()
      try? handle.write(contentsOf: line)
    } else {
      try? line.write(to: log)
    }
  }
}

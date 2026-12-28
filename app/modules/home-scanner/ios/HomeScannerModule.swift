import ExpoModulesCore
import RoomPlan
import UIKit

public class HomeScannerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HomeScanner")

    Function("deviceInfo") { () -> [String: Any] in
      [
        "supported": RoomCaptureSession.isSupported, "metric": Locale.current.measurementSystem == .metric,
        "build": Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "?",
      ]
    }

    // MARK: Saved spaces

    Function("readSpaces") { () -> [String] in
      Files.names(in: Files.spaces).compactMap { id in
        try? String(contentsOf: Files.spaces.appendingPathComponent(id).appendingPathComponent("space.json"), encoding: .utf8)
      }
    }

    Function("saveSpace") { (id: String, json: String) in
      try Data(json.utf8).write(to: Files.file(id, "space.json"), options: .atomic)
    }

    Function("deleteSpace") { (id: String) in try Files.delete(space: id) }
    Function("deleteScans") { (space: String, scans: [String]) in try Files.delete(scans: scans, in: space) }

    Function("oldScans") { () -> [String] in Files.names(in: Files.oldScans) }

    AsyncFunction("importOldScan") { (name: String, space: String) -> [[String: Any]] in
      try RoomData.importOld(name, into: space)
    }

    AsyncFunction("mergeRooms") { (space: String, scans: [String]) async throws -> [String: Any]? in
      do {
        return try await RoomData.merge(space: space, scans: scans)
      } catch {
        Files.note("Joining failed: \(error)")
        throw error
      }
    }

    Function("readSettings") { () -> String? in
      UserDefaults.standard.string(forKey: "settings")
    }

    Function("saveSettings") { (json: String) in
      UserDefaults.standard.set(json, forKey: "settings")
    }

    // Nil until something has been logged.
    Function("note") { (message: String) in Files.note(message) }
    Function("logFile") { () -> String? in
      FileManager.default.fileExists(atPath: Files.log.path) ? Files.log.absoluteString : nil
    }

    Function("record") { (name: String, text: String) in try Files.record(name, text) }
    AsyncFunction("report") { () -> String in try Files.report().absoluteString }

    // MARK: Files to share. Each returns the new file's address.

    AsyncFunction("writeText") { (name: String, text: String) -> String in
      let url = try Files.export(name)
      try Data(text.utf8).write(to: url, options: .atomic)
      return url.absoluteString
    }

    AsyncFunction("writePdf") { (name: String, pages: String) -> String in
      let url = try Files.export(name)
      try Drawing.pdf(JSONDecoder().decode([Page].self, from: Data(pages.utf8)), to: url)
      return url.absoluteString
    }.runOnQueue(.main)

    AsyncFunction("writePng") { (name: String, page: String) -> String in
      let url = try Files.export(name)
      try Drawing.png(JSONDecoder().decode(Page.self, from: Data(page.utf8)), to: url)
      return url.absoluteString
    }.runOnQueue(.main)

    AsyncFunction("writeModel") { (name: String, solids: String) -> String in
      let url = try Files.export(name)
      try Model.write(JSONDecoder().decode([Solid].self, from: Data(solids.utf8)), to: url)
      return url.absoluteString
    }

    // MARK: Views

    View(HomeScannerView.self) {
      Events("onScanEvent", "onLive")
      Prop("wholeHouse") { (view: HomeScannerView, whole: Bool) in view.wholeHouse = whole }
      Prop("light") { (view: HomeScannerView, on: Bool) in view.light = on }

      AsyncFunction("startRoom") { (view: HomeScannerView, space: String, scan: String, continuing: Bool) in
        try view.startRoom(space: space, scan: scan, continuing: continuing)
      }.runOnQueue(.main)

      AsyncFunction("finishRoom") { (view: HomeScannerView) in
        try view.finishRoom()
      }.runOnQueue(.main)

      AsyncFunction("nextRoom") { (view: HomeScannerView, scan: String) in
        try view.nextRoom(scan)
      }.runOnQueue(.main)

      AsyncFunction("close") { (view: HomeScannerView) in
        view.close()
      }.runOnQueue(.main)
    }

    View(ModelView.self) {
      Events("onPick")
      Prop("solids") { (view: ModelView, json: String) in view.solids = json }
      Prop("line") { (view: ModelView, json: String) in view.measure = json }
      Prop("still") { (view: ModelView, still: Bool) in view.still = still }
      Prop("real") { (view: ModelView, real: Bool) in view.real = real }
      Prop("picked") { (view: ModelView, ids: [String]) in view.picked = ids }
      OnViewDidUpdateProps { (view: ModelView) in view.update() }
      AsyncFunction("zoom") { (view: ModelView, by: Double) in view.zoom(by) }.runOnQueue(.main)
    }

    View(DrawingView.self) {
      Prop("shapes") { (view: DrawingView, json: String) in view.setShapes(json) }
    }

    View(GlassView.self) {
      Prop("kind") { (view: GlassView, kind: String) in view.setKind(kind) }
    }

    View(SymbolView.self) {
      Prop("name") { (view: SymbolView, name: String) in view.name = name }
      Prop("size") { (view: SymbolView, size: Double) in view.size = size }
      Prop("weight") { (view: SymbolView, weight: String) in view.weight = weight }
      Prop("color") { (view: SymbolView, color: UIColor) in view.setColor(color) }
    }

    View(SegmentsView.self) {
      Events("onPicked")
      Prop("labels") { (view: SegmentsView, labels: [String]) in view.setLabels(labels) }
      Prop("selected") { (view: SegmentsView, index: Int) in view.setSelected(index) }
    }
  }
}

final class ScannerException: GenericException<String>, @unchecked Sendable {
  override var reason: String { param }
}

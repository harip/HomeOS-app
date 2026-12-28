import CoreVideo
import Foundation
import ImageIO
import Vision

/// Says what kind of room the camera is looking at, with the image recognizer built into the phone.
/// It is a neural net from Apple. Nothing is downloaded, and no picture is kept or leaves the phone.
final class Sight {
  /// Apple's words for what we want to know. The words on the right match RoomPlan's own labels.
  static let kinds = [
    "bedroom": "bedroom", "bathroom": "bathroom", "bathroom_room": "bathroom", "kitchen": "kitchen", "kitchen_room": "kitchen",
    "living_room": "livingRoom", "dining_room": "diningRoom", "closet": "closet", "garage": "garage",
  ]
  private let queue = DispatchQueue(label: "homeos.sight", qos: .utility)
  private var busy = false
  private var last = Date.distantPast
  private var answer: String?

  /// Starts looking, at most once a second, and not when the phone is hot. Call on the main thread.
  func look(_ picture: CVPixelBuffer, _ side: CGImagePropertyOrientation) {
    let hot = ProcessInfo.processInfo.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue
    guard !busy, !hot, Date().timeIntervalSince(last) > 1 else { return }
    busy = true
    last = Date()
    queue.async {
      let kind = try? Self.kind(of: picture, side)
      DispatchQueue.main.async {
        self.busy = false
        self.answer = kind ?? nil
      }
    }
  }

  /// The newest answer, once.
  func take() -> String? {
    defer { answer = nil }
    return answer
  }

  /// Nil when it isn't sure. A blank wall or a cupboard door says little.
  static func kind(of picture: CVPixelBuffer, _ side: CGImagePropertyOrientation) throws -> String? {
    let request = VNClassifyImageRequest()
    try VNImageRequestHandler(cvPixelBuffer: picture, orientation: side).perform([request])
    // Apple's own measure: right about 8 times out of 10 at this level.
    let sure = (request.results ?? []).filter { kinds[$0.identifier] != nil && $0.hasMinimumRecall(0.01, forPrecision: 0.8) }
    return sure.max { $0.confidence < $1.confidence }.flatMap { kinds[$0.identifier] }
  }
}

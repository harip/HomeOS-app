import UIKit
import UIKit.UIGestureRecognizerSubclass

/// All fingers on the 3D model in one place. Apple's separate pan, pinch and rotate recognizers don't know of each
/// other: when one finger lands first, the model kept turning during a pinch.
final class Hands: UIGestureRecognizer {
  /// Points moved by one finger.
  var onSpin: (CGPoint) -> Void = { _ in }
  /// The middle of two fingers, before and after, how much they spread, and their turn clockwise.
  var onHold: (CGPoint, CGPoint, CGFloat, CGFloat) -> Void = { _, _, _, _ in }
  var onDown: () -> Void = {}
  /// Lifted while still moving. Points per second, and the middle of two fingers, or nil for one.
  var onThrow: (CGPoint, CGPoint?) -> Void = { _, _ in }

  private var fingers: [UITouch] = []
  private var last: [CGPoint] = []
  /// One finger must move a little before it counts, also when it's left over from two.
  private var loose = false
  private var start = CGPoint.zero
  /// A small turn while pinching is not meant.
  private var twisted: CGFloat = 0
  private var twisting = false
  private var speed = CGPoint.zero
  private var moved: TimeInterval = 0
  private var pair: (speed: CGPoint, middle: CGPoint, time: TimeInterval)?

  private func rebase() {
    last = fingers.map { $0.location(in: view) }
    start = last.first ?? .zero
    loose = false
    twisted = 0
    twisting = false
    speed = .zero
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    if fingers.isEmpty { onDown() }
    for touch in touches {
      if fingers.count < 2 { fingers.append(touch) } else { ignore(touch, for: event) }
    }
    pair = nil
    rebase()
    if fingers.count == 2, state == .possible { state = .began }
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    guard !fingers.isEmpty else { return }
    let now = fingers.map { $0.location(in: view) }
    let step = max(event.timestamp - moved, 0.001)
    if now.count == 1 {
      if !loose {
        guard hypot(now[0].x - start.x, now[0].y - start.y) > (state == .possible ? 8 : 14) else { return }
        // Begin here, or the model would jump.
        loose = true
        last = now
        moved = event.timestamp
        state = state == .possible ? .began : .changed
        return
      }
      let d = CGPoint(x: now[0].x - last[0].x, y: now[0].y - last[0].y)
      remember(d, step)
      onSpin(d)
    } else {
      let (from, to) = (Self.middle(last), Self.middle(now))
      let (a, b) = (Self.apart(last), Self.apart(now))
      let turn = remainder(atan2(b.y, b.x) - atan2(a.y, a.x), 2 * .pi)
      twisted += turn
      let begins = !twisting && abs(twisted) > 0.15
      if begins { twisting = true }
      remember(CGPoint(x: to.x - from.x, y: to.y - from.y), step)
      onHold(from, to, hypot(b.x, b.y) / max(hypot(a.x, a.y), 1), twisting && !begins ? turn : 0)
    }
    last = now
    moved = event.timestamp
    if state != .possible { state = .changed }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    let two = fingers.count == 2
    let still = event.timestamp - moved > 0.08
    let (speed, loose) = (still ? .zero : self.speed, self.loose)
    if two { pair = (speed, Self.middle(last), event.timestamp) }
    fingers.removeAll { touches.contains($0) }
    if !fingers.isEmpty { return rebase() }
    if state == .possible {
      state = .failed
      return
    }
    // Two fingers rarely lift at the same moment.
    if let pair, !loose || two, event.timestamp - pair.time < 0.15 {
      onThrow(pair.speed, pair.middle)
    } else if loose, !two {
      onThrow(speed, nil)
    }
    state = .ended
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    state = state == .possible ? .failed : .cancelled
  }

  override func reset() {
    fingers = []
    pair = nil
    rebase()
  }

  private func remember(_ d: CGPoint, _ step: TimeInterval) {
    speed = CGPoint(x: speed.x * 0.5 + d.x / step * 0.5, y: speed.y * 0.5 + d.y / step * 0.5)
  }

  private static func middle(_ p: [CGPoint]) -> CGPoint {
    p.count < 2 ? p.first ?? .zero : CGPoint(x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2)
  }
  private static func apart(_ p: [CGPoint]) -> CGPoint {
    p.count < 2 ? .zero : CGPoint(x: p[1].x - p[0].x, y: p[1].y - p[0].y)
  }
}

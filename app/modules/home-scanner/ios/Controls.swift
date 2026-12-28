import ExpoModulesCore
import UIKit

/// Frosted glass to put behind content. It turns solid when the person asks for less transparency.
final class GlassView: ExpoView {
  private let blur = UIVisualEffectView()
  private let tint = UIView()
  private var kind = "panel"

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    clipsToBounds = true
    addSubview(blur)
    addSubview(tint)
    NotificationCenter.default.addObserver(
      self, selector: #selector(update), name: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil)
    update()
  }

  func setKind(_ value: String) {
    kind = value
    update()
  }

  @objc private func update() {
    let solid = UIAccessibility.isReduceTransparencyEnabled
    // Camera controls stay dark in both light and dark mode.
    overrideUserInterfaceStyle = kind == "camera" ? .dark : .unspecified
    blur.effect = solid ? nil : UIBlurEffect(style: kind == "camera" ? .systemThinMaterialDark : .systemUltraThinMaterial)
    tint.backgroundColor = UIColor { [kind] traits in
      let dark = traits.userInterfaceStyle == .dark || kind == "camera"
      let base = dark ? UIColor(red: 0.11, green: 0.11, blue: 0.118, alpha: 1) : UIColor(red: 0.98, green: 0.98, blue: 0.988, alpha: 1)
      if solid { return dark ? base : .white }
      switch kind {
      case "camera": return base.withAlphaComponent(0.65)
      case "sheet": return base.withAlphaComponent(dark ? 0.86 : 0.84)
      default: return dark ? base.withAlphaComponent(0.5) : UIColor.white.withAlphaComponent(0.6)
      }
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    blur.frame = bounds
    tint.frame = bounds
  }
}

/// An SF Symbol.
final class SymbolView: ExpoView {
  private let image = UIImageView()
  var name = "" { didSet { update() } }
  var size = 17.0 { didSet { update() } }
  var weight = "regular" { didSet { update() } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    image.contentMode = .center
    // The words beside a symbol say what it means.
    image.isAccessibilityElement = false
    accessibilityElementsHidden = true
    addSubview(image)
  }

  func setColor(_ color: UIColor) { image.tintColor = color }

  private func update() {
    let weights: [String: UIImage.SymbolWeight] = ["regular": .regular, "medium": .medium, "semibold": .semibold, "bold": .bold]
    image.image = UIImage(
      systemName: name, withConfiguration: UIImage.SymbolConfiguration(pointSize: size, weight: weights[weight] ?? .regular))
    image.accessibilityLabel = ""
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    image.frame = bounds
  }
}

final class SegmentsView: ExpoView {
  let onPicked = EventDispatcher()
  private let control = UISegmentedControl()
  private var labels: [String] = []
  private var selected = 0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    control.addTarget(self, action: #selector(changed), for: .valueChanged)
    control.apportionsSegmentWidthsByContent = false
    addSubview(control)
  }

  func setLabels(_ value: [String]) {
    guard value != labels else { return }
    labels = value
    control.removeAllSegments()
    for (i, label) in value.enumerated() { control.insertSegment(withTitle: label, at: i, animated: false) }
    setSelected(selected)
  }

  func setSelected(_ value: Int) {
    selected = value
    if value < control.numberOfSegments { control.selectedSegmentIndex = value }
  }

  @objc private func changed() {
    selected = control.selectedSegmentIndex
    onPicked(["index": selected])
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    control.frame = bounds
  }
}

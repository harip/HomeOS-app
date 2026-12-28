import ExpoModulesCore
import UIKit

/// One item of the drawing list in src/home/plan.ts.
struct Shape: Decodable {
  var t: String
  var p: [Double]?
  var fill: String?
  var stroke: String?
  var w: Double?
  var dash: Bool?
  var open: Bool?
  var x: Double?
  var y: Double?
  var r: Double?
  var from: Double?
  var to: Double?
  var text: String?
  var size: Double?
  var color: String?
  var bold: Bool?
  var angle: Double?
  var back: String?
  var align: String?
}

struct Page: Decodable {
  var width: Double
  var height: Double
  var shapes: [Shape]
}

/// Draws plans the same way on screen, in a PDF and in an image.
enum Drawing {
  private static var colors: [String: UIColor] = [:]

  /// #RRGGBB or #RRGGBBAA
  static func color(_ text: String) -> UIColor {
    if let known = colors[text] { return known }
    let hex = String(text.dropFirst())
    let value = UInt64(hex.count == 6 ? hex + "FF" : hex, radix: 16) ?? 0xFF
    let part = { (shift: UInt64) in CGFloat((value >> shift) & 0xFF) / 255 }
    let color = UIColor(red: part(24), green: part(16), blue: part(8), alpha: part(0))
    colors[text] = color
    return color
  }

  static func draw(_ shapes: [Shape], in context: CGContext) {
    for shape in shapes {
      switch shape.t {
      case "poly": polygon(shape, context)
      case "arc":
        guard let x = shape.x, let y = shape.y, let r = shape.r, let from = shape.from, let to = shape.to else { continue }
        context.addArc(center: CGPoint(x: x, y: y), radius: r, startAngle: from, endAngle: to, clockwise: to < from)
        context.setStrokeColor(color(shape.stroke ?? "#000000").cgColor)
        context.setLineWidth(shape.w ?? 1)
        context.strokePath()
      case "text": text(shape, context)
      default: continue
      }
    }
  }

  private static func polygon(_ shape: Shape, _ context: CGContext) {
    guard let p = shape.p, p.count > 3 else { return }
    let path = CGMutablePath()
    path.move(to: CGPoint(x: p[0], y: p[1]))
    for i in stride(from: 2, to: p.count - 1, by: 2) { path.addLine(to: CGPoint(x: p[i], y: p[i + 1])) }
    if shape.open != true { path.closeSubpath() }
    if let fill = shape.fill {
      context.addPath(path)
      context.setFillColor(color(fill).cgColor)
      context.fillPath()
    }
    if let stroke = shape.stroke {
      context.saveGState()
      context.addPath(path)
      context.setStrokeColor(color(stroke).cgColor)
      context.setLineWidth(shape.w ?? 1)
      context.setLineJoin(.miter)
      if shape.dash == true { context.setLineDash(phase: 0, lengths: [6, 4]) }
      context.strokePath()
      context.restoreGState()
    }
  }

  private static func text(_ shape: Shape, _ context: CGContext) {
    guard let text = shape.text, let x = shape.x, let y = shape.y else { return }
    let font = UIFont.monospacedDigitSystemFont(ofSize: shape.size ?? 12, weight: shape.bold == true ? .semibold : .regular)
    let words = NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: color(shape.color ?? "#000000")])
    let size = words.size()
    context.saveGState()
    context.translateBy(x: x, y: y)
    context.rotate(by: shape.angle ?? 0)
    let box = CGRect(x: shape.align == "left" ? 0 : -size.width / 2, y: -size.height / 2, width: size.width, height: size.height)
    if let back = shape.back {
      let plate = box.insetBy(dx: -(shape.size ?? 12) * 0.35, dy: -(shape.size ?? 12) * 0.08)
      context.addPath(UIBezierPath(roundedRect: plate, cornerRadius: plate.height * 0.3).cgPath)
      context.setFillColor(color(back).cgColor)
      context.fillPath()
    }
    UIGraphicsPushContext(context)
    words.draw(in: box)
    UIGraphicsPopContext()
    context.restoreGState()
  }

  static func pdf(_ pages: [Page], to url: URL) throws {
    let renderer = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: pages.first?.width ?? 612, height: pages.first?.height ?? 792))
    try renderer.writePDF(to: url) { context in
      for page in pages {
        context.beginPage(withBounds: CGRect(x: 0, y: 0, width: page.width, height: page.height), pageInfo: [:])
        draw(page.shapes, in: context.cgContext)
      }
    }
  }

  static func png(_ page: Page, to url: URL) throws {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 3
    format.opaque = true
    let size = CGSize(width: page.width, height: page.height)
    let data = UIGraphicsImageRenderer(size: size, format: format).pngData { context in
      UIColor.white.setFill()
      context.fill(CGRect(origin: .zero, size: size))
      draw(page.shapes, in: context.cgContext)
    }
    try data.write(to: url, options: .atomic)
  }
}

final class DrawingView: ExpoView {
  private var shapes: [Shape] = []

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .clear
    isOpaque = false
    contentMode = .redraw
    isUserInteractionEnabled = false
  }

  func setShapes(_ json: String) {
    shapes = (try? JSONDecoder().decode([Shape].self, from: Data(json.utf8))) ?? []
    setNeedsDisplay()
  }

  override func draw(_ rect: CGRect) {
    guard let context = UIGraphicsGetCurrentContext() else { return }
    Drawing.draw(shapes, in: context)
  }
}

import ARKit
import AVFoundation
import ExpoModulesCore
import RoomPlan
import SceneKit

/// The camera screen. Scans rooms one after another in a single AR session. Origin.swift keeps them
/// in one coordinate system. It also shades what the phone hasn't looked at yet.
/// Every finished room is saved before the next can start.
final class HomeScannerView: ExpoView {
  let onScanEvent = EventDispatcher()
  let onLive = EventDispatcher()

  /// One scan goes through the whole house, so what lies behind a wall is not pointed at.
  var wholeHouse = false

  /// The phone's own light, for dark rooms. `tick` keeps it on, because starting a scan turns it off.
  var light = false { didSet { if light != oldValue { shine() } } }
  private var lightNoted = ""

  private enum Phase { case idle, locating, scanning, saving, closed }

  private let arSession = ARSession()
  private let bridge = CaptureBridge()
  private var captureView: RoomCaptureView?
  /// Shows the camera while the phone finds its place again.
  private var finder: ARSCNView?
  private let shade = ShadeView()
  private var timer: Timer?

  private var phase = Phase.idle
  private var space = ""
  private var scan = ""
  /// The room to begin as soon as the current one has stopped.
  private var upNext: String?
  private var running = false
  private var lostPlace = false
  /// Updates since the current room was told to stop. RoomPlan should answer within a moment.
  private var waited = 0
  /// Answers that came too late and must be ignored.
  private var late = 0
  private var room: CapturedRoom?
  private var coverage = Coverage()
  private var guide = Guide()
  private var origin = Origin()
  private var frames: FrameWatch?
  private let sight = Sight()
  private var lastSeen = ""
  private var advice: RoomCaptureSession.Instruction = .normal
  private var lastTracking = ""
  private var lastAim = ""

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    bridge.owner = self
    shade.isUserInteractionEnabled = false
    NotificationCenter.default.addObserver(
      self, selector: #selector(enteredBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    for view in [captureView, finder, shade] as [UIView?] { view?.frame = bounds }
  }

  /// `continuing` means the space already has rooms this one must line up with.
  func startRoom(space: String, scan: String, continuing: Bool) throws {
    guard RoomCaptureSession.isSupported else {
      throw ScannerException("This device has no LiDAR scanner.")
    }
    guard phase == .idle else { throw ScannerException("Finish the current room first.") }
    self.space = space
    self.scan = scan
    UIApplication.shared.isIdleTimerDisabled = true
    if timer == nil {
      timer = Timer.scheduledTimer(withTimeInterval: 0.35, repeats: true) { [weak self] _ in self?.tick() }
    }
    if frames == nil { frames = FrameWatch { [weak self] in self?.newFrame() } }
    if continuing && (!running || lostPlace) {
      try locate()
    } else {
      capture()
    }
  }

  private func locate() throws {
    let file = try Files.file(space, "place.worldmap")
    guard let data = try? Data(contentsOf: file),
      let map = try? NSKeyedUnarchiver.unarchivedObject(ofClass: ARWorldMap.self, from: data)
    else {
      throw ScannerException("HomeOS can't find its place in this space again, so a new room wouldn't line up. Your rooms are saved.")
    }
    phase = .locating
    origin = Origin(shift: Origins.of(space)[Origins.place])
    let configuration = ARWorldTrackingConfiguration()
    configuration.initialWorldMap = map
    if finder == nil {
      let view = ARSCNView(frame: bounds)
      view.session = arSession
      addSubview(view)
      finder = view
    }
    arSession.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    Files.note("Finding the saved place")
    onScanEvent(["type": "locating"])
  }

  private func capture() {
    lostPlace = false
    running = true
    finder?.removeFromSuperview()
    finder = nil
    if captureView == nil {
      let view = RoomCaptureView(frame: bounds, arSession: arSession)
      view.captureSession.delegate = bridge
      view.delegate = bridge
      // Our own model and guidance take the place of Apple's.
      view.isModelEnabled = false
      addSubview(view)
      captureView = view
      addSubview(shade)
      shade.frame = bounds
    }
    phase = .scanning
    room = nil
    coverage = Coverage()
    guide = Guide()
    advice = .normal
    var configuration = RoomCaptureSession.Configuration()
    configuration.isCoachingEnabled = false
    // This moves ARKit's zero point to the phone. `newFrame` notices.
    let before = arSession.currentFrame
    origin.begin(camera: before?.camera.transform, time: before?.timestamp ?? 0)
    captureView?.captureSession.run(configuration: configuration)
    shade.follow(arSession)
    Files.note("Room \(scan) started")
    onScanEvent(["type": "started"])
  }

  func finishRoom() throws {
    if phase == .saving, let skipped = upNext {
      // The next room hasn't begun, so there is nothing of it to save.
      upNext = nil
      onScanEvent(["type": "error", "scan": skipped, "message": "The room had not started."])
      return
    }
    guard phase == .scanning else { throw ScannerException("No room is being scanned.") }
    phase = .saving
    shade.stop()
    onScanEvent(["type": "saving"])
    // Keep the AR session running so the next room lines up with this one.
    captureView?.captureSession.stop(pauseARSession: false)
  }

  /// Ends this room and begins the next without a pause. This one is built and saved meanwhile.
  func nextRoom(_ scan: String) throws {
    guard phase == .scanning else { throw ScannerException("No room is being scanned.") }
    upNext = scan
    waited = 0
    phase = .saving
    captureView?.captureSession.stop(pauseARSession: false)
  }

  /// RoomPlan never said the room had ended. Keep the room as it was last shown and go on with the next.
  private func giveUpWaiting(next: String) {
    let (ended, live, space, shift) = (scan, room, self.space, origin.shift)
    Files.note("Room \(ended) never ended. Going on with the next.")
    late += 1
    upNext = nil
    scan = next
    capture()
    if let live, !RoomData.walls(live).isEmpty {
      keep(live, space, "\(ended).json")
      Origins.keep(shift, for: ended, in: space)
      onScanEvent(["type": "saved", "scan": RoomData.scan(live, id: ended, date: Date(), shift: shift)])
    } else {
      onScanEvent(["type": "error", "scan": ended, "message": "This room couldn't be saved. Walk through it again."])
    }
  }

  @objc private func enteredBackground() {
    guard phase != .closed, running || phase == .locating else { return }
    Files.note("App went to the background")
    lostPlace = true
    // The camera stops in the background, so keep what this room has so far.
    if phase == .scanning { try? finishRoom() }
  }

  func close() {
    guard phase != .closed else { return }
    light = false
    let wasScanning = phase == .scanning
    phase = .closed
    timer?.invalidate()
    timer = nil
    frames?.stop()
    frames = nil
    shade.stop()
    UIApplication.shared.isIdleTimerDisabled = false
    if wasScanning { captureView?.captureSession.stop() }
    arSession.pause()
    Files.note("Scanner closed")
  }

  deinit {
    frames?.stop()
    timer?.invalidate()
    arSession.pause()
  }

  // MARK: - Live updates, on the main thread

  private func newFrame() {
    guard running, phase == .scanning || phase == .saving, let frame = arSession.currentFrame else { return }
    if case .notAvailable = frame.camera.trackingState { return }
    if let moved = origin.follow(frame.camera.transform, time: frame.timestamp) {
      let s = origin.shift.columns
      Files.note(String(format: "Zero point moved %.2f m. The shift is now %.2f %.2f %.2f, turned %.1f", moved, s.3.x, s.3.y, s.3.z, atan2(s.2.x, s.2.z) * 180 / .pi))
    }
  }

  private func shine() {
    // The camera ARKit uses. Another one would interrupt it.
    guard let camera = ARWorldTrackingConfiguration.configurableCaptureDeviceForPrimaryCamera ?? AVCaptureDevice.default(for: .video),
      camera.hasTorch, light != camera.isTorchActive
    else { return }
    // Not available while the phone is too hot.
    guard !light || camera.isTorchAvailable else { return noteLight("not available now") }
    do {
      try camera.lockForConfiguration()
      defer { camera.unlockForConfiguration() }
      // The system lowers this level when the phone gets warm.
      if light { try camera.setTorchModeOn(level: AVCaptureDevice.maxAvailableTorchLevel) } else { camera.torchMode = .off }
      noteLight(light ? "on" : "off")
    } catch {
      noteLight("failed: \(error)")
    }
  }

  private func noteLight(_ words: String) {
    if words != lightNoted { Files.note("Light \(words)") }
    lightNoted = words
  }

  private func tick() {
    if light { shine() }
    let frame = arSession.currentFrame
    let tracking = Self.words(frame?.camera.trackingState)
    if tracking != lastTracking {
      lastTracking = tracking
      Files.note("Tracking \(tracking)")
    }
    if phase == .locating {
      if tracking == "normal" {
        Files.note("Found the saved place")
        capture()
      }
      return
    }
    if phase == .saving, let upNext {
      waited += 1
      if waited > 12 { giveUpWaiting(next: upNext) }
      return
    }
    guard let frame else { return }
    // In the home's coordinates. Coverage and the arrow keep to ARKit's own.
    let camera = origin.shift * frame.camera.transform
    let place = camera.columns.3
    let at = tracking == "normal" ? ["x": Double(place.x), "y": Double(place.z), "up": Double(place.y)] : nil
    var seen: String?
    if tracking == "normal", running, phase == .idle || phase == .scanning {
      seen = sight.take()
      sight.look(frame.capturedImage, side())
      if let seen, seen != lastSeen {
        lastSeen = seen
        Files.note("Looks like: \(seen)")
      }
    }
    if phase == .idle, running {
      // Between rooms, the app still needs to know where the phone is.
      var live: [String: Any] = ["share": 0.0, "covered": false, "lost": lostPlace]
      live["at"] = at
      live["facing"] = Double(Guide.heading(camera))
      live["look"] = seen
      onLive(live)
      return
    }
    guard phase == .scanning else { return }

    let look = Self.look(frame)
    if tracking == "normal" { coverage.remember(look) }
    let walls = (room.map(RoomData.walls) ?? []).map { wall -> Coverage.Wall in
      let c = wall.transform.columns
      return Coverage.Wall(
        center: SIMD3(c.3.x, c.3.y, c.3.z), along: SIMD3(c.0.x, c.0.y, c.0.z),
        width: wall.dimensions.x, height: wall.dimensions.y)
    }
    var result = coverage.update(walls: walls, look: tracking == "normal" ? look : nil)
    let left = result.patches.count
    if wholeHouse {
      let c = frame.camera.transform.columns.3
      result.patches = Coverage.inSight(result.patches, walls: walls, from: SIMD3(c.x, c.y, c.z))
    }
    shade.show(result.covered ? [] : result.patches)

    var live: [String: Any] = ["share": Double(result.share), "covered": result.covered]
    live["at"] = at
    live["facing"] = Double(Guide.heading(camera))
    if tracking == "normal", !result.covered {
      let aim = guide.next(result.patches, walls: walls.count, camera: frame.camera.transform, hidden: result.patches.count < left)
      live["aim"] = ["kind": aim.kind, "turn": Double(aim.turn), "tilt": Double(aim.tilt), "missing": aim.missing]
      if aim.kind != lastAim {
        lastAim = aim.kind
        Files.note("Guide: \(aim.kind) \(Int(aim.turn)) \(Int(aim.tilt))\(aim.missing ? " missing wall" : "")")
      }
    }
    live["problem"] = problem(frame)
    live["look"] = seen
    if let room { live["scan"] = RoomData.scan(room, id: scan, date: Date(), shift: origin.shift) }
    onLive(live)
  }

  /// Which way up the camera's picture is.
  private func side() -> CGImagePropertyOrientation {
    switch window?.windowScene?.interfaceOrientation {
    case .landscapeRight: return .up
    case .landscapeLeft: return .down
    case .portraitUpsideDown: return .left
    default: return .right
    }
  }

  /// The one thing the person should change right now, if anything.
  private func problem(_ frame: ARFrame) -> String? {
    if case .limited(let reason) = frame.camera.trackingState {
      switch reason {
      case .excessiveMotion: return "slow"
      case .insufficientFeatures: return "plain"
      default: return "starting"
      }
    }
    if let light = frame.lightEstimate?.ambientIntensity, light < 100 { return "dark" }
    switch advice {
    case .slowDown: return "slow"
    case .turnOnLight: return "dark"
    case .moveCloseToWall: return "closer"
    case .moveAwayFromWall: return "back"
    case .lowTexture: return "plain"
    default: return nil
    }
  }

  private static func words(_ state: ARCamera.TrackingState?) -> String {
    switch state {
    case .normal: return "normal"
    case .limited(let reason): return "limited: \(reason)"
    default: return "unavailable"
    }
  }

  private static func look(_ frame: ARFrame) -> Coverage.Look {
    let k = frame.camera.intrinsics
    let image = frame.camera.imageResolution
    var size = SIMD2(Int(image.width), Int(image.height))
    var depth: [Float]?
    if let map = (frame.smoothedSceneDepth ?? frame.sceneDepth)?.depthMap {
      CVPixelBufferLockBaseAddress(map, .readOnly)
      defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
      if CVPixelBufferGetPixelFormatType(map) == kCVPixelFormatType_DepthFloat32,
        let base = CVPixelBufferGetBaseAddress(map) {
        size = SIMD2(CVPixelBufferGetWidth(map), CVPixelBufferGetHeight(map))
        let bytes = CVPixelBufferGetBytesPerRow(map)
        var values: [Float] = []
        values.reserveCapacity(size.x * size.y)
        for row in 0..<size.y {
          let line = (base + row * bytes).assumingMemoryBound(to: Float.self)
          values.append(contentsOf: UnsafeBufferPointer(start: line, count: size.x))
        }
        depth = values
      }
    }
    let scale = Float(size.x) / Float(image.width)
    return Coverage.Look(
      camera: frame.camera.transform, focal: SIMD2(k.columns.0.x, k.columns.1.y) * scale,
      middle: SIMD2(k.columns.2.x, k.columns.2.y) * scale, size: size, depth: depth)
  }

  fileprivate func roomChanged(_ room: CapturedRoom) {
    if phase == .scanning { self.room = room }
  }

  fileprivate func instruction(_ instruction: RoomCaptureSession.Instruction) {
    advice = instruction
    Files.note("Guidance: \(instruction)")
  }

  // MARK: - Saving

  fileprivate func captureEnded(_ data: CapturedRoomData, error: Error?) {
    if let error { Files.note("Scan ended with an error: \(error)") }
    guard phase != .closed else { return }
    if late > 0, phase == .scanning, error == nil {
      late -= 1
      Files.note("Ignored a late ending")
      return
    }
    if phase == .scanning {
      shade.stop()
      onScanEvent(["type": "saving"])
    }
    phase = .saving
    let next = upNext
    upNext = nil
    let (space, scan) = (self.space, self.scan)
    // The next scan has its own zero point.
    let shift = origin.shift
    let live = room
    let warning = error.map { "The scan stopped early: \($0.localizedDescription) What it captured is saved." }

    if let next, !lostPlace {
      self.scan = next
      capture()
    }

    Task { @MainActor in
      do {
        // Save the raw scan first. It can be processed again if a later step fails.
        keep(data, space, "\(scan)-raw.json")
        let room = try await finished(data, live: live)
        guard !RoomData.walls(room).isEmpty else { throw ScannerException("No walls were found. Point the camera at the walls and try again.") }
        // The app stores its own copy of the room, so it is safe even if this file fails.
        // Without the file, only Apple's joining step is skipped.
        keep(room, space, "\(scan).json")
        Origins.keep(shift, for: scan, in: space)
        Files.note("Room \(scan) finished: \(room.walls.count) walls, \(room.objects.count) objects. Live it had \(live?.walls.count ?? 0) walls.")
        if !lostPlace { savePlace(space) }
        if phase == .saving, self.scan == scan { phase = .idle }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        var event: [String: Any] = ["type": "saved", "scan": RoomData.scan(room, id: scan, date: Date(), shift: shift)]
        event["warning"] = warning
        onScanEvent(event)
      } catch {
        Files.note("Room \(scan) failed: \(error)")
        if phase == .saving, self.scan == scan { phase = .idle }
        onScanEvent(["type": "error", "scan": scan, "message": (error as? ScannerException)?.reason ?? error.localizedDescription])
      }
    }
  }

  private func keep<T: Encodable>(_ value: T, _ space: String, _ name: String) {
    do {
      try Files.write(value, to: Files.file(space, name))
    } catch {
      Files.note("File \(name) not saved: \(error)")
    }
  }

  /// Apple's finished room, or the room as it was last shown live if that step fails.
  private func finished(_ data: CapturedRoomData, live: CapturedRoom?) async throws -> CapturedRoom {
    do {
      let room = try await RoomBuilder(options: [.beautifyObjects]).capturedRoom(from: data)
      if RoomData.walls(room).isEmpty, let live { return live }
      return room
    } catch {
      Files.note("Finishing failed, using the live room: \(error)")
      guard let live else { throw error }
      return live
    }
  }

  private func savePlace(_ space: String) {
    let shift = origin.shift
    arSession.getCurrentWorldMap { [weak self] map, error in
      do {
        guard let map else { throw error ?? CocoaError(.fileWriteUnknown) }
        let data = try NSKeyedArchiver.archivedData(withRootObject: map, requiringSecureCoding: true)
        DispatchQueue.main.async {
          // The zero point moved meanwhile, so it's unclear which one the map has. The next room saves it again.
          if let self, !simd_almost_equal_elements(self.origin.shift, shift, 0.001) { return Files.note("Place not saved: the zero point moved") }
          do {
            try data.write(to: Files.file(space, "place.worldmap"), options: .atomic)
            Origins.keep(shift, for: Origins.place, in: space)
          } catch {
            Files.note("Place not saved: \(error)")
          }
        }
      } catch {
        Files.note("Place not saved: \(error)")
      }
    }
  }
}

/// Calls back for every picture on the screen, without holding on to the view.
private final class FrameWatch: NSObject {
  private var link: CADisplayLink?
  private let call: () -> Void
  init(_ call: @escaping () -> Void) {
    self.call = call
    super.init()
    link = CADisplayLink(target: Step(self), selector: #selector(Step.step))
    link?.add(to: .main, forMode: .common)
  }
  func stop() { link?.invalidate(); link = nil }

  private final class Step: NSObject {
    weak var watch: FrameWatch?
    init(_ watch: FrameWatch) { self.watch = watch }
    @objc func step() { watch?.call() }
  }
}

/// Blue stripes on the walls that still need scanning, drawn over the camera.
private final class ShadeView: SCNView {
  private weak var session: ARSession?
  private var link: CADisplayLink?
  private let eye = SCNNode()
  private let stripes = SCNNode()

  init() {
    super.init(frame: .zero, options: nil)
    backgroundColor = .clear
    isOpaque = false
    let scene = SCNScene()
    eye.camera = SCNCamera()
    scene.rootNode.addChildNode(eye)
    scene.rootNode.addChildNode(stripes)
    self.scene = scene
    pointOfView = eye
    preferredFramesPerSecond = 30
  }

  required init?(coder: NSCoder) { nil }

  func follow(_ session: ARSession) {
    self.session = session
    link?.invalidate()
    let link = CADisplayLink(target: Step(self), selector: #selector(Step.step))
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 24, maximum: 30, preferred: 30)
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  func stop() {
    link?.invalidate()
    link = nil
    show([])
  }

  fileprivate func step() {
    guard let camera = session?.currentFrame?.camera, bounds.width > 0 else { return }
    let side = window?.windowScene?.interfaceOrientation ?? .portrait
    eye.simdTransform = camera.viewMatrix(for: side).inverse
    eye.camera?.projectionTransform = SCNMatrix4(
      camera.projectionMatrix(for: side, viewportSize: bounds.size, zNear: 0.05, zFar: 30))
  }

  func show(_ patches: [Coverage.Patch]) {
    guard !patches.isEmpty else {
      stripes.geometry = nil
      return
    }
    var points: [SCNVector3] = []
    var places: [CGPoint] = []
    var order: [Int32] = []
    for patch in patches {
      let along = simd_normalize(patch.side)
      let first = Int32(points.count)
      for (s, u) in [(-1, -1), (1, -1), (1, 1), (-1, 1)] as [(Float, Float)] {
        let p = patch.center + patch.side * s + patch.up * u
        points.append(SCNVector3(p))
        places.append(CGPoint(x: Double(simd_dot(p, along)) / 0.2, y: Double(p.y) / 0.2))
      }
      order += [0, 1, 2, 0, 2, 3].map { first + $0 }
    }
    let shape = SCNGeometry(
      sources: [SCNGeometrySource(vertices: points), SCNGeometrySource(textureCoordinates: places)],
      elements: [SCNGeometryElement(indices: order, primitiveType: .triangles)])
    shape.materials = [Self.material]
    stripes.geometry = shape
  }

  private static let material: SCNMaterial = {
    let blue = UIColor(red: 0.04, green: 0.52, blue: 1, alpha: 1)
    let image = UIGraphicsImageRenderer(size: CGSize(width: 64, height: 64)).image { context in
      blue.withAlphaComponent(0.22).setFill()
      context.fill(CGRect(x: 0, y: 0, width: 64, height: 64))
      blue.withAlphaComponent(0.7).setStroke()
      for x in stride(from: -64, through: 64, by: 32) {
        let line = UIBezierPath()
        line.move(to: CGPoint(x: x - 8, y: 72))
        line.addLine(to: CGPoint(x: x + 72, y: -8))
        line.lineWidth = 7
        line.stroke()
      }
    }
    let material = SCNMaterial()
    material.lightingModel = .constant
    material.diffuse.contents = image
    material.diffuse.wrapS = .repeat
    material.diffuse.wrapT = .repeat
    material.diffuse.mipFilter = .linear
    material.isDoubleSided = true
    material.writesToDepthBuffer = false
    return material
  }()

  /// Keeps the display link from holding on to the view.
  private final class Step: NSObject {
    weak var view: ShadeView?
    init(_ view: ShadeView) { self.view = view }
    @objc func step() { view?.step() }
  }
}

/// RoomPlan's view delegate must support NSCoding, so it lives outside the view.
@objc(HomeScannerCaptureBridge)
private final class CaptureBridge: NSObject, RoomCaptureSessionDelegate, RoomCaptureViewDelegate {
  weak var owner: HomeScannerView?

  override init() { super.init() }
  required init?(coder: NSCoder) { super.init() }
  func encode(with coder: NSCoder) {}

  // We build and save the room ourselves, so Apple's review step is skipped.
  func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool { false }

  func captureSession(_ session: RoomCaptureSession, didUpdate room: CapturedRoom) {
    DispatchQueue.main.async { self.owner?.roomChanged(room) }
  }

  func captureSession(_ session: RoomCaptureSession, didProvide instruction: RoomCaptureSession.Instruction) {
    DispatchQueue.main.async { self.owner?.instruction(instruction) }
  }

  func captureSession(_ session: RoomCaptureSession, didEndWith data: CapturedRoomData, error: Error?) {
    DispatchQueue.main.async { self.owner?.captureEnded(data, error: error) }
  }
}

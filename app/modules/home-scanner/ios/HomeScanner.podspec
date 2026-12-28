Pod::Spec.new do |s|
  s.name           = 'HomeScanner'
  s.version        = '0.1.0'
  s.summary        = 'Room scanning for HomeOS'
  s.description    = 'Scans rooms with RoomPlan, saves each one, and joins them into one model.'
  s.author         = 'HomeOS'
  s.homepage       = 'https://example.com'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'ARKit', 'RoomPlan', 'SceneKit', 'Vision'
  s.source_files   = '**/*.swift'
end

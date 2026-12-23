Pod::Spec.new do |s|
  s.name           = 'AutocutEngine'
  s.version        = '0.1.0'
  s.summary        = 'Motor de vídeo local de AutoCut AI'
  s.description    = 'Lectura, análisis y exportación de vídeo con AVFoundation.'
  s.author         = 'AutoCut AI'
  s.homepage       = 'https://example.invalid/autocut-ai'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'CoreMedia', 'CoreVideo', 'UIKit'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end

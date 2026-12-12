Pod::Spec.new do |s|
  s.name = 'VouchBootClock'
  s.version = '1.0.0'
  s.summary = 'Vouch native elapsed time provider'
  s.description = s.summary
  s.homepage = 'https://github.com/Tick3t-World/Vouch-mobile'
  s.license = { :type => 'Proprietary' }
  s.author = 'Tick3t'
  s.source = { :git => 'https://github.com/Tick3t-World/Vouch-mobile.git' }
  s.platform = :ios, '15.1'
  s.swift_version = '5.9'
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.static_framework = true
end

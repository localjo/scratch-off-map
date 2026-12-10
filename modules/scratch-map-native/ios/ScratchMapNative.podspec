Pod::Spec.new do |s|
  s.name           = 'ScratchMapNative'
  s.version        = '1.0.0'
  s.summary        = 'Storage, iCloud sync and subscription for Scratch Map'
  s.description    = 'Shares the visited list with the widget, syncs it through iCloud and handles the subscription.'
  s.author         = 'd5n5 LLC'
  s.homepage       = 'https://d5n5.com'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

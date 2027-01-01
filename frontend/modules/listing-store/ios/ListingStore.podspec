Pod::Spec.new do |s|
  s.name = 'ListingStore'
  s.version = '1.0.0'
  s.summary = 'InvestorMart listing purchases'
  s.author = 'InvestorMart'
  s.homepage = 'https://investormart.in'
  s.license = { :type => 'Proprietary' }
  s.source = { :git => 'https://github.com/krishtechh/investomart.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'StoreKit'
  s.source_files = '*.swift'
end

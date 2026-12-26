import Foundation
public typealias NSRect = CGRect
public typealias NSSize = CGSize
public class ICDevice: NSObject { public var name: String? { nil }; public var uuidString: String? { nil }; public var persistentIDString: String? { nil }; public weak var delegate: ICDeviceDelegate?; public func requestOpenSession() {}; public func requestCloseSession() {} }
public protocol ICDeviceDelegate: AnyObject { func device(_ device: ICDevice, didOpenSessionWithError error: Error?); func device(_ device: ICDevice, didCloseSessionWithError error: Error?); func didRemove(_ device: ICDevice) }
public protocol ICScannerDeviceDelegate: ICDeviceDelegate {}
public protocol ICDeviceBrowserDelegate: AnyObject { func deviceBrowser(_ browser: ICDeviceBrowser, didAdd device: ICDevice, moreComing: Bool); func deviceBrowser(_ browser: ICDeviceBrowser, didRemove device: ICDevice, moreGoing: Bool) }
public enum ICDeviceTypeMask: UInt { case camera = 1, scanner = 2 }
public enum ICDeviceLocationTypeMask: UInt { case local = 256, shared = 512, bonjour = 1024, bluetooth = 2048, remote = 65024 }
public class ICDeviceBrowser: NSObject { public weak var delegate: ICDeviceBrowserDelegate?; public var browsedDeviceTypeMask = ICDeviceTypeMask.scanner; public func start() {} }
public enum ICScannerFunctionalUnitType: UInt { case flatbed = 0, positiveTransparency, negativeTransparency, documentFeeder }
public enum ICScannerPixelDataType: UInt { case BW = 0, gray, RGB }
public enum ICScannerBitDepth: UInt { case depth1Bit = 1, depth8Bits = 8, depth16Bits = 16 }
public enum ICScannerMeasurementUnit: UInt { case inches = 0 }
public enum ICScannerDocumentType: UInt { case typeDefault = 0, typeA4 = 1 }
public enum ICScannerTransferMode: UInt { case fileBased = 0, memoryBased }
public class ICScannerFunctionalUnit: NSObject { public var type: ICScannerFunctionalUnitType { .flatbed }; public var pixelDataType = ICScannerPixelDataType.gray; public var supportedBitDepths: IndexSet { [] }; public var bitDepth = ICScannerBitDepth.depth8Bits; public var supportedResolutions: IndexSet { [] }; public var resolution = 0; public var measurementUnit = ICScannerMeasurementUnit.inches; public var physicalSize: NSSize { .zero }; public var scanArea = NSRect.zero }
public class ICScannerFunctionalUnitDocumentFeeder: ICScannerFunctionalUnit { public var supportedDocumentTypes: IndexSet { [] }; public var documentType = ICScannerDocumentType.typeA4; public var documentSize: NSSize { .zero }; public var supportsDuplexScanning: Bool { false }; public var duplexScanningEnabled = false; public var documentLoaded: Bool { false } }
public class ICScannerFunctionalUnitFlatbed: ICScannerFunctionalUnit { public var supportedDocumentTypes: IndexSet { [] }; public var documentType = ICScannerDocumentType.typeA4; public var documentSize: NSSize { .zero } }
public class ICScannerBandData: NSObject { public var fullImageWidth: Int { 0 }; public var fullImageHeight: Int { 0 }; public var bytesPerRow: Int { 0 }; public var bitsPerPixel: Int { 0 }; public var bitsPerComponent: Int { 0 }; public var numComponents: Int { 0 }; public var isBigEndian: Bool { false }; public var dataStartRow: Int { 0 }; public var dataNumRows: Int { 0 }; public var dataBuffer: Data? { nil } }
public class ICScannerDevice: ICDevice { public var availableFunctionalUnitTypes: [NSNumber] { [] }; public var selectedFunctionalUnit: ICScannerFunctionalUnit { ICScannerFunctionalUnit() }; public func requestSelect(_ t: ICScannerFunctionalUnitType) {}; public func requestScan() {}; public func cancelScan() {}; public var transferMode = ICScannerTransferMode.fileBased; public var maxMemoryBandSize: UInt32 = 0 }

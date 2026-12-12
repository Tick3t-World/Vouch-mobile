import ExpoModulesCore
import Darwin
import Foundation

public class VouchBootClockModule: Module {
  private func bootSession() throws -> String {
    var size = 0
    guard sysctlbyname("kern.bootsessionuuid", nil, &size, nil, 0) == 0,
          size > 1, size <= 128 else { throw ClockError.unavailable }
    var bytes = [CChar](repeating: 0, count: size)
    let result = bytes.withUnsafeMutableBytes { buffer in
      sysctlbyname("kern.bootsessionuuid", buffer.baseAddress, &size, nil, 0)
    }
    guard result == 0, bytes.contains(0) else { throw ClockError.unavailable }
    let value = String(cString: bytes)
    guard let uuid = UUID(uuidString: value) else { throw ClockError.unavailable }
    return uuid.uuidString
  }
  enum ClockError: Error { case unavailable }
  public func definition() -> ModuleDefinition {
    Name("VouchBootClock")
    Function("sample") { () throws -> [String: Any] in
      let before = try self.bootSession()
      var info = mach_timebase_info_data_t()
      guard mach_timebase_info(&info) == KERN_SUCCESS, info.denom > 0 else { throw ClockError.unavailable }
      let elapsed = floor(Double(mach_continuous_time()) * Double(info.numer) / Double(info.denom) / 1_000_000)
      guard before == (try self.bootSession()), elapsed.isFinite, elapsed >= 0 else { throw ClockError.unavailable }
      return ["bootId": "ios:" + before, "elapsedMs": elapsed]
    }
  }
}

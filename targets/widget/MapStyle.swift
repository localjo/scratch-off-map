import AppIntents
import SwiftUI

// Colours for the map. The app has the same palette in src/mapStyle.ts.
// Keep the two files in step.

enum MapStyleOption: String, AppEnum {
  case gold
  case atlas
  case minimal

  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Map Style"
  static var caseDisplayRepresentations: [MapStyleOption: DisplayRepresentation] = [
    .gold: "Scratch Gold",
    .atlas: "Atlas",
    .minimal: "Minimal"
  ]
}

enum AppearanceOption: String, AppEnum {
  case system
  case light
  case dark

  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Appearance"
  static var caseDisplayRepresentations: [AppearanceOption: DisplayRepresentation] = [
    .system: "Match System",
    .light: "Light",
    .dark: "Dark"
  ]
}

struct Palette {
  let background: Color
  /// Unvisited land. Two stops, drawn as a diagonal gradient for a foil look.
  let land: [Color]
  /// Line between visited countries, and around them.
  let border: Color
  /// Line between unvisited countries: a darker tone of the land colour.
  let landBorder: Color
  let text: Color
  let subtext: Color
  /// nil = one colour per continent
  let visited: Color?
  let isDark: Bool

  static func resolve(_ style: MapStyleOption, dark: Bool) -> Palette {
    switch (style, dark) {
    case (.gold, true):
      return Palette(background: Color(hex: 0x15161A), land: [Color(hex: 0xF0CE6E), Color(hex: 0xB5832A)], border: Color(hex: 0x15161A), landBorder: Color(hex: 0x8A6218), text: Color(hex: 0xF4E3B0), subtext: Color(hex: 0xA99C7C), visited: nil, isDark: true)
    case (.gold, false):
      return Palette(background: Color(hex: 0xFBF5E6), land: [Color(hex: 0xEBC560), Color(hex: 0xBF8C2C)], border: Color(hex: 0xFBF5E6), landBorder: Color(hex: 0x94691A), text: Color(hex: 0x4A3A12), subtext: Color(hex: 0x8A7A52), visited: nil, isDark: false)
    case (.atlas, true):
      return Palette(background: Color(hex: 0x0F2233), land: [Color(hex: 0x42566B), Color(hex: 0x364759)], border: Color(hex: 0x0F2233), landBorder: Color(hex: 0x27364A), text: Color(hex: 0xE8F1F8), subtext: Color(hex: 0x8FA6B8), visited: nil, isDark: true)
    case (.atlas, false):
      return Palette(background: Color(hex: 0xD3E8F3), land: [Color(hex: 0xF7F0DE), Color(hex: 0xEDE3CB)], border: Color(hex: 0xD3E8F3), landBorder: Color(hex: 0xCFC3A2), text: Color(hex: 0x17324A), subtext: Color(hex: 0x5B7890), visited: nil, isDark: false)
    case (.minimal, true):
      return Palette(background: Color(hex: 0x1C1C1E), land: [Color(hex: 0x3F3F45), Color(hex: 0x3A3A3F)], border: Color(hex: 0x1C1C1E), landBorder: Color(hex: 0x2C2C31), text: .white, subtext: Color(hex: 0x98989F), visited: Color(hex: 0xF2C14E), isDark: true)
    case (.minimal, false):
      return Palette(background: .white, land: [Color(hex: 0xDDDDE2), Color(hex: 0xD6D6DB)], border: .white, landBorder: Color(hex: 0xC2C2C8), text: Color(hex: 0x111111), subtext: Color(hex: 0x6C6C70), visited: Color(hex: 0xD99A1C), isDark: false)
    }
  }

  /// Colour of a visited country. `shade` is 1...7 and gives neighbours slightly different tones.
  func visitedColor(continent: String, hue baseHue: Double, shade: Int) -> Color {
    if let visited {
      return visited
    }
    let step = Double(((shade - 1) % 7 + 7) % 7 - 3) // -3...3
    var hue = (baseHue + step * 5).truncatingRemainder(dividingBy: 360)
    if hue < 0 { hue += 360 }
    var saturation = 0.74 - abs(step) * 0.05
    var brightness = (isDark ? 0.94 : 0.86) + step * 0.025
    if continent == "AN" {
      saturation = 0.28
      brightness = isDark ? 0.97 : 0.9
    }
    return Color(
      hue: hue / 360,
      saturation: min(max(saturation, 0), 1),
      brightness: min(max(brightness, 0), 1)
    )
  }
}

extension Color {
  init(hex: UInt32) {
    self.init(
      .sRGB,
      red: Double((hex >> 16) & 0xFF) / 255,
      green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255,
      opacity: 1
    )
  }
}

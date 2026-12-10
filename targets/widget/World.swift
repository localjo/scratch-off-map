import CoreGraphics
import Foundation
import SwiftUI

struct Country {
  let id: String
  let continent: String
  let shade: Int
  let center: CGPoint
  /// Rough size in map units. Places smaller than a point on screen get a dot.
  let size: CGFloat
  let path: Path
}

struct Continent: Identifiable {
  let id: String
  let name: String
  let hue: Double
  var total: Int = 0
}

struct World {
  let size: CGSize
  let countries: [Country]
  let continents: [Continent]
  let selectableCount: Int

  static let shared = World()

  private struct RawWorld: Decodable {
    let w: CGFloat
    let h: CGFloat
    let c: [RawCountry]
  }

  private struct RawCountry: Decodable {
    let id: String
    let k: String
    let m: Int
    let x: CGFloat
    let y: CGFloat
    let s: CGFloat
    let r: [[CGFloat]]
  }

  private init() {
    var continents = [
      Continent(id: "AF", name: "Africa", hue: 332),
      Continent(id: "AS", name: "Asia", hue: 8),
      Continent(id: "EU", name: "Europe", hue: 135),
      Continent(id: "NA", name: "N. America", hue: 212),
      Continent(id: "OC", name: "Oceania", hue: 178),
      Continent(id: "SA", name: "S. America", hue: 272),
      Continent(id: "AN", name: "Antarctica", hue: 196)
    ]

    guard let data = WorldData.json.data(using: .utf8),
          let raw = try? JSONDecoder().decode(RawWorld.self, from: data) else {
      size = CGSize(width: 2000, height: 1129)
      countries = []
      self.continents = continents
      selectableCount = 0
      return
    }

    var list: [Country] = []
    list.reserveCapacity(raw.c.count)
    for item in raw.c {
      var path = Path()
      for ring in item.r where ring.count >= 6 {
        path.move(to: CGPoint(x: ring[0], y: ring[1]))
        var index = 2
        while index + 1 < ring.count {
          path.addLine(to: CGPoint(x: ring[index], y: ring[index + 1]))
          index += 2
        }
        path.closeSubpath()
      }
      list.append(
        Country(
          id: item.id,
          continent: item.k,
          shade: item.m,
          center: CGPoint(x: item.x, y: item.y),
          size: item.s,
          path: path
        )
      )
      if !item.id.isEmpty, let position = continents.firstIndex(where: { $0.id == item.k }) {
        continents[position].total += 1
      }
    }

    size = CGSize(width: raw.w, height: raw.h)
    countries = list
    self.continents = continents
    selectableCount = list.filter { !$0.id.isEmpty }.count
  }

  func visitedCount(in continent: String, visited: Set<String>) -> Int {
    countries.filter { $0.continent == continent && visited.contains($0.id) }.count
  }
}

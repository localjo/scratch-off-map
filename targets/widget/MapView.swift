import SwiftUI
import WidgetKit

/// Draws one layer of the map. The widget stacks two layers, unvisited land and
/// visited countries, so that the system can tint the visited layer by itself
/// when the Home Screen is in tinted or clear mode.
struct MapLayer: View {
  enum Part {
    case unvisited
    case visited
  }

  let part: Part
  let visited: Set<String>
  let palette: Palette
  /// False in tinted, clear and other non full colour modes, where only the shape matters.
  let fullColor: Bool
  /// Share of the map height to show, counted from the top. Below 1, the strip of
  /// Antarctica at the bottom is cut off so the rest of the world can be larger.
  var visibleHeight: CGFloat = 1

  var body: some View {
    Canvas(rendersAsynchronously: false) { context, size in
      let world = World.shared
      let shownHeight = world.size.height * visibleHeight
      let scale = min(size.width / world.size.width, size.height / shownHeight)
      let offsetX = (size.width - world.size.width * scale) / 2
      let offsetY = (size.height - shownHeight * scale) / 2
      context.clip(to: Path(CGRect(x: offsetX, y: offsetY, width: world.size.width * scale, height: shownHeight * scale)))
      let transform = CGAffineTransform(translationX: offsetX, y: offsetY).scaledBy(x: scale, y: scale)
      let hues = Dictionary(uniqueKeysWithValues: world.continents.map { ($0.id, $0.hue) })

      let foil = GraphicsContext.Shading.linearGradient(
        Gradient(colors: palette.land),
        startPoint: CGPoint(x: offsetX, y: offsetY),
        endPoint: CGPoint(x: offsetX + world.size.width * scale, y: offsetY + world.size.height * scale)
      )
      let border = GraphicsContext.Shading.color(palette.border)
      let landBorder = GraphicsContext.Shading.color(palette.landBorder)

      for country in world.countries {
        let isVisited = !country.id.isEmpty && visited.contains(country.id)
        if isVisited != (part == .visited) {
          continue
        }

        let shading: GraphicsContext.Shading
        if isVisited {
          let hue = hues[country.continent] ?? 0
          shading = .color(palette.visitedColor(continent: country.continent, hue: hue, shade: country.shade))
        } else {
          shading = foil
        }

        // Islands too small to have an outline are drawn as dots only.
        if !country.path.isEmpty {
          let shape = country.path.applying(transform)
          context.fill(shape, with: shading, style: FillStyle(eoFill: true))
          if fullColor {
            context.stroke(shape, with: isVisited ? border : landBorder, lineWidth: isVisited ? 0.35 : 0.5)
          }
        }

        // Islands and microstates are too small to see at this scale. Give them a dot.
        let onScreen = country.size * scale
        let needsDot = isVisited ? onScreen < 2.2 : (onScreen < 1.2 && !country.id.isEmpty)
        if needsDot {
          let radius: CGFloat = isVisited ? 1.8 : 0.7
          let center = country.center.applying(transform)
          let dot = Path(ellipseIn: CGRect(x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2))
          context.fill(dot, with: shading)
        }
      }
    }
  }
}

struct MapView: View {
  let visited: Set<String>
  let palette: Palette
  /// See `MapLayer.visibleHeight`.
  var visibleHeight: CGFloat = 1
  @Environment(\.widgetRenderingMode) private var renderingMode

  var body: some View {
    let fullColor = renderingMode == .fullColor
    let size = World.shared.size
    ZStack {
      MapLayer(part: .unvisited, visited: visited, palette: palette, fullColor: fullColor, visibleHeight: visibleHeight)
        .opacity(fullColor ? 1 : 0.3)
      MapLayer(part: .visited, visited: visited, palette: palette, fullColor: fullColor, visibleHeight: visibleHeight)
        .widgetAccentable()
    }
    .aspectRatio(size.width / (size.height * visibleHeight), contentMode: .fit)
  }
}

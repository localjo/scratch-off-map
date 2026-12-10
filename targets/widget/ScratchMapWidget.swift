import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Configuration (long-press the widget, then Edit Widget)

struct MapConfigIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Scratch Off Map"
  static var description = IntentDescription("Choose how your map looks.")

  @Parameter(title: "Style", default: .gold)
  var style: MapStyleOption

  @Parameter(title: "Appearance", default: .system)
  var appearance: AppearanceOption
}

// MARK: - Timeline

struct MapEntry: TimelineEntry {
  let date: Date
  let visited: Set<String>
  let unlocked: Bool
  let style: MapStyleOption
  let appearance: AppearanceOption

  /// Shown in the widget gallery and while the widget loads.
  static let sampleVisited: Set<String> = [
    "US", "CA", "MX", "CR", "CO", "PE", "BR", "AR", "GB", "IE", "FR", "ES", "PT", "DE", "NL", "IT", "CH",
    "AT", "HU", "GR", "SE", "NO", "IS", "MA", "EG", "KE", "ZA", "TR", "AE", "IN", "TH", "VN", "ID", "JP",
    "KR", "AU", "NZ"
  ]

  static let sample = MapEntry(
    date: Date(), visited: sampleVisited, unlocked: true, style: .gold, appearance: .system
  )
}

struct MapProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> MapEntry {
    .sample
  }

  func snapshot(for configuration: MapConfigIntent, in context: Context) async -> MapEntry {
    if context.isPreview {
      return MapEntry(
        date: Date(),
        visited: MapEntry.sampleVisited,
        unlocked: true,
        style: configuration.style,
        appearance: configuration.appearance
      )
    }
    return await makeEntry(for: configuration).entry
  }

  func timeline(for configuration: MapConfigIntent, in context: Context) async -> Timeline<MapEntry> {
    let (entry, unlockedUntil) = await makeEntry(for: configuration)
    // The app reloads the widget after every change. This refresh re-checks the purchase,
    // and it runs right when the free trial ends so the widget locks on time.
    var next = Date().addingTimeInterval(6 * 60 * 60)
    let trialEnd = Date(timeIntervalSince1970: unlockedUntil).addingTimeInterval(1)
    if entry.unlocked, trialEnd < next {
      next = trialEnd
    }
    return Timeline(entries: [entry], policy: .after(next))
  }

  private func makeEntry(for configuration: MapConfigIntent) async -> (entry: MapEntry, unlockedUntil: Double) {
    let until = await SharedStore.unlockedUntil()
    let entry = MapEntry(
      date: Date(),
      visited: SharedStore.visited(),
      unlocked: until > Date().timeIntervalSince1970,
      style: configuration.style,
      appearance: configuration.appearance
    )
    return (entry, until)
  }
}

// MARK: - Views

struct ScratchMapWidgetView: View {
  let entry: MapEntry
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var colorScheme

  private var palette: Palette {
    let dark: Bool
    switch entry.appearance {
    case .system: dark = colorScheme == .dark
    case .light: dark = false
    case .dark: dark = true
    }
    return Palette.resolve(entry.style, dark: dark)
  }

  var body: some View {
    let palette = self.palette
    Group {
      if entry.unlocked {
        unlockedBody(palette)
      } else {
        lockedBody(palette)
      }
    }
    .padding(family == .systemMedium ? 8 : 14)
    .containerBackground(for: .widget) {
      palette.background
    }
  }

  /// The layout follows the widget size. Medium is the map alone, as large as it can be.
  /// Large and extra large have room left over, so they add the counts per continent.
  @ViewBuilder
  private func unlockedBody(_ palette: Palette) -> some View {
    let visited = entry.visited
    switch family {
    case .systemMedium:
      // A medium widget is wider than the map. Leaving out the strip of Antarctica
      // lets the rest of the world fill the width.
      MapView(visited: visited, palette: palette, visibleHeight: 0.88)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    case .systemExtraLarge:
      // Wide on iPad. Stack the parts instead if a device gives this size a tall shape.
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 16) {
          MapView(visited: visited, palette: palette)
            .frame(minWidth: 420)
          VStack(alignment: .leading, spacing: 10) {
            Headline(visited: visited, palette: palette)
            ContinentGrid(visited: visited, palette: palette, columns: 1)
          }
          .frame(width: 160)
        }
        stacked(visited, palette)
      }
    default:
      stacked(visited, palette)
    }
  }

  private func stacked(_ visited: Set<String>, _ palette: Palette) -> some View {
    VStack(spacing: 10) {
      MapView(visited: visited, palette: palette)
      Headline(visited: visited, palette: palette)
      ContinentGrid(visited: visited, palette: palette, columns: 2)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
  }

  private func lockedBody(_ palette: Palette) -> some View {
    ZStack {
      MapView(visited: [], palette: palette, visibleHeight: family == .systemMedium ? 0.88 : 1)
        .opacity(0.35)
      VStack(spacing: 6) {
        Image(systemName: "lock.fill")
          .font(.title2)
        Text("Open Scratch Off Map to unlock your widget")
          .font(.footnote.weight(.semibold))
          .multilineTextAlignment(.center)
      }
      .foregroundStyle(palette.text)
      .padding(12)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

private func percentText(_ visited: Set<String>) -> String {
  let total = max(World.shared.selectableCount, 1)
  let percent = Double(visited.count) / Double(total) * 100
  return percent > 0 && percent < 1 ? "<1% of the world" : "\(Int(percent.rounded()))% of the world"
}

private struct Headline: View {
  let visited: Set<String>
  let palette: Palette

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Text("\(visited.count)")
        .font(.system(size: 24, weight: .bold, design: .rounded))
        .foregroundStyle(palette.text)
      Text(visited.count == 1 ? "place visited" : "places visited")
        .font(.footnote)
        .foregroundStyle(palette.subtext)
      Spacer(minLength: 4)
      Text(percentText(visited))
        .font(.footnote.weight(.semibold))
        .foregroundStyle(palette.subtext)
    }
    .lineLimit(1)
    .minimumScaleFactor(0.7)
  }
}

private struct ContinentGrid: View {
  let visited: Set<String>
  let palette: Palette
  let columns: Int

  var body: some View {
    // Antarctica has only a few entries. Leave it out of the grid to keep six tidy cells.
    let continents = World.shared.continents.filter { $0.id != "AN" }
    let grid = Array(repeating: GridItem(.flexible(), spacing: 14), count: columns)
    LazyVGrid(columns: grid, alignment: .leading, spacing: 7) {
      ForEach(continents) { continent in
        ContinentRow(
          continent: continent,
          count: World.shared.visitedCount(in: continent.id, visited: visited),
          palette: palette
        )
      }
    }
  }
}

private struct ContinentRow: View {
  let continent: Continent
  let count: Int
  let palette: Palette

  var body: some View {
    let color = palette.visitedColor(continent: continent.id, hue: continent.hue, shade: 4)
    let fraction = continent.total > 0 ? CGFloat(count) / CGFloat(continent.total) : 0
    VStack(alignment: .leading, spacing: 3) {
      HStack(spacing: 4) {
        Text(continent.name)
          .font(.caption2.weight(.medium))
          .foregroundStyle(palette.text)
        Spacer(minLength: 2)
        Text("\(count)/\(continent.total)")
          .font(.caption2.monospacedDigit())
          .foregroundStyle(palette.subtext)
      }
      .lineLimit(1)
      GeometryReader { proxy in
        ZStack(alignment: .leading) {
          Capsule().fill(palette.subtext.opacity(0.25))
          Capsule()
            .fill(color)
            .frame(width: count > 0 ? max(proxy.size.width * fraction, 4) : 0)
            .widgetAccentable()
        }
      }
      .frame(height: 4)
    }
  }
}

// MARK: - Widget

struct ScratchMapWidget: Widget {
  let kind = "ScratchMapWidget"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: MapConfigIntent.self, provider: MapProvider()) { entry in
      ScratchMapWidgetView(entry: entry)
    }
    .configurationDisplayName("Scratch Off Map")
    .description("Your world map, with every place you have visited in colour.")
    .supportedFamilies([.systemLarge, .systemExtraLarge, .systemMedium])
    .contentMarginsDisabled()
  }
}

#Preview(as: .systemLarge) {
  ScratchMapWidget()
} timeline: {
  MapEntry.sample
}

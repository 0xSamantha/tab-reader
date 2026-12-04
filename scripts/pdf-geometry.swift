import Foundation
import CoreGraphics
import PDFKit

func fail(_ message: String) -> Never {
  FileHandle.standardError.write(Data("\(message)\n".utf8))
  exit(1)
}

let args = CommandLine.arguments
guard args.count >= 2 else { fail("usage: pdf-geometry.swift <file.pdf> [scale]") }
let pdfPath = args[1]
let scale: Double = args.count >= 3 ? (Double(args[2]) ?? 3.0) : 3.0

guard let cgDoc = CGPDFDocument(URL(fileURLWithPath: pdfPath) as CFURL) else {
  fail("cannot open \(pdfPath)")
}
guard let pkDoc = PDFDocument(url: URL(fileURLWithPath: pdfPath)) else {
  fail("PDFKit cannot open \(pdfPath)")
}

func isDark(_ data: UnsafeMutablePointer<UInt8>, _ rowBytes: Int, _ x: Int, _ y: Int) -> Bool {
  let i = y * rowBytes + x * 4
  return Int(data[i]) + Int(data[i + 1]) + Int(data[i + 2]) < 420
}

struct LineCluster {
  var y: Double
  var x0: Double
  var x1: Double
}

var pagesOut: [[String: Any]] = []

for pageIndex in 0..<cgDoc.numberOfPages {
  guard let cgPage = cgDoc.page(at: pageIndex + 1),
        let pkPage = pkDoc.page(at: pageIndex) else { continue }

  let box = cgPage.getBoxRect(.cropBox)
  let pkBox = pkPage.bounds(for: .cropBox)
  let mediaBox = pkPage.bounds(for: .mediaBox)
  let w = Int((box.width * CGFloat(scale)).rounded())
  let h = Int((box.height * CGFloat(scale)).rounded())

  guard let ctx = CGContext(
    data: nil,
    width: w,
    height: h,
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue
  ) else { fail("cannot render page \(pageIndex + 1)") }

  ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
  ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  ctx.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
  ctx.translateBy(x: -box.origin.x, y: -box.origin.y)
  ctx.drawPDFPage(cgPage)

  guard let rawData = ctx.data else { fail("no pixel data for page \(pageIndex + 1)") }
  let data = rawData.assumingMemoryBound(to: UInt8.self)
  let rowBytes = ctx.bytesPerRow

  var warnings: [String] = []
  let minRun = Int(0.40 * Double(w))
  let heavyTotal = Int(0.55 * Double(w))
  var runs: [(row: Int, x0: Int, x1: Int)] = []

  for y in 0..<h {
    var bestLen = 0
    var curLen = 0
    var total = 0
    var first = -1
    var last = -1
    for x in 0..<w {
      if isDark(data, rowBytes, x, y) {
        total += 1
        last = x
        if first < 0 { first = x }
        curLen += 1
        if curLen > bestLen { bestLen = curLen }
      } else {
        curLen = 0
      }
    }
    if bestLen >= minRun || total >= heavyTotal {
      runs.append((y, first, last))
    }
  }

  var clusters: [LineCluster] = []
  var current: [(row: Int, x0: Int, x1: Int)] = []

  func flushLine() {
    guard !current.isEmpty else { return }
    let rows = current.map { $0.row }
    let y = Double(rows.reduce(0, +)) / Double(rows.count)
    clusters.append(LineCluster(y: y, x0: Double(current.map { $0.x0 }.min() ?? 0), x1: Double(current.map { $0.x1 }.max() ?? 0)))
    current = []
  }

  for run in runs {
    if let last = current.last, run.row - last.row > 3 {
      flushLine()
    }
    current.append(run)
  }
  flushLine()

  var staves: [[LineCluster]] = []
  if clusters.count >= 2 {
    var gaps: [Double] = []
    for i in 1..<clusters.count {
      gaps.append(clusters[i].y - clusters[i - 1].y)
    }
    let medianGap = gaps.sorted()[gaps.count / 2]
    let gapThreshold = max(24, min(2 * medianGap, 120))
    for line in clusters {
      if let lastStaff = staves.last, let lastLine = lastStaff.last, line.y - lastLine.y <= gapThreshold {
        staves[staves.count - 1].append(line)
      } else {
        staves.append([line])
      }
    }
  } else {
    staves = clusters.map { [$0] }
  }

  var staffOut: [[String: Any]] = []
  var measureOffsetHint = 0

  for staff in staves {
    let count = staff.count
    let kind: String
    if count == 4 || count == 6 { kind = "tab" } else if count == 5 { kind = "notation" } else { kind = "other" }
    if kind == "other" && count > 1 {
      warnings.append("staff with \(count) lines not classified")
    }

    if kind == "tab" {
      let yTop = staff.first!.y
      let yBot = staff.last!.y
      let x0 = staff.map { $0.x0 }.min() ?? 0
      let x1 = staff.map { $0.x1 }.max() ?? 0
      let rowStart = max(0, Int(yTop) - 5)
      let rowEnd = min(h - 1, Int(yBot) + 5)
      let span = rowEnd - rowStart + 1
      let threshold = Int(0.85 * Double(span))
      var candidateCols: [Int] = []
      for x in Int(x0)...Int(x1) {
        var darkCount = 0
        for y in rowStart...rowEnd where isDark(data, rowBytes, x, y) {
          darkCount += 1
        }
        if darkCount >= threshold { candidateCols.append(x) }
      }

      var centers: [Double] = []
      var group: [Int] = []
      for col in candidateCols {
        if let last = group.last, col - last > 1 {
          centers.append(Double(group.reduce(0, +)) / Double(group.count))
          group = []
        }
        group.append(col)
      }
      if !group.isEmpty {
        centers.append(Double(group.reduce(0, +)) / Double(group.count))
      }

      let mergeGap = 10.0 * CGFloat(scale)
      var merged: [Double] = []
      for center in centers {
        if let last = merged.last, center - last <= mergeGap {
          merged[merged.count - 1] = (last + center) / 2
        } else {
          merged.append(center)
        }
      }

      let letterZone = 8.0 * CGFloat(scale)
      let endZone = 10.0 * CGFloat(scale)
      var boundaries: [Double] = [x0]
      for center in merged where center - x0 >= letterZone && x1 - center >= endZone {
        boundaries.append(center)
      }
      boundaries.append(x1)

      let widths = zip(boundaries, boundaries.dropFirst()).map { $1 - $0 }
      let sortedWidths = widths.sorted()
      let median = sortedWidths.isEmpty ? 0 : sortedWidths[sortedWidths.count / 2]
      if median > 0 {
        for (i, width) in widths.enumerated() {
          if width > 1.8 * median {
            warnings.append("page \(pageIndex + 1) measure \(i) is very wide (\(Int(width))px vs median \(Int(median))px) - possible missed barline")
          }
          if width < 0.35 * median {
            warnings.append("page \(pageIndex + 1) measure \(i) is very narrow (\(Int(width))px vs median \(Int(median))px)")
          }
        }
      }
      measureOffsetHint += widths.count

      staffOut.append([
        "kind": kind,
        "lineCount": count,
        "lines": staff.map { $0.y },
        "x0": x0,
        "x1": x1,
        "boundaries": boundaries,
      ])
    } else {
      staffOut.append([
        "kind": kind,
        "lineCount": count,
        "lines": staff.map { $0.y },
        "x0": staff.map { $0.x0 }.min() ?? 0,
        "x1": staff.map { $0.x1 }.max() ?? 0,
        "boundaries": [],
      ])
    }
  }

  let text = pkPage.string ?? ""
  var tokens = Set<String>()
  for token in text.split(whereSeparator: { $0.isWhitespace }) {
    tokens.insert(String(token))
  }

  var multiRects: [CGRect] = []
  func findMatches(_ token: String) -> [PDFSelection] {
    pkDoc.findString(token, withOptions: []).filter { selection in
      guard selection.pages.count == 1, let p = selection.pages.first else { return false }
      return pkDoc.index(for: p) == pageIndex
    }
  }
  for token in tokens where token.count >= 2 {
    for selection in findMatches(token) {
      multiRects.append(selection.bounds(for: pkPage))
    }
  }

  var glyphOut: [[String: Any]] = []
  let singleChars = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "X", "x"]
  for ch in singleChars {
    for selection in findMatches(ch) {
      let b = selection.bounds(for: pkPage)
      let center = CGPoint(x: b.midX, y: b.midY)
      let covered = multiRects.contains { rect in
        rect.insetBy(dx: -0.5, dy: -0.5).contains(center)
      }
      if covered { continue }
      let px = (b.origin.x - pkBox.origin.x) * CGFloat(scale)
      let py = (pkBox.origin.y + pkBox.height - (b.origin.y + b.height)) * CGFloat(scale)
      glyphOut.append([
        "t": ch,
        "x": Double(px + b.width * CGFloat(scale) / 2),
        "y": Double(py + b.height * CGFloat(scale) / 2),
      ])
    }
  }

  for token in tokens where token.hasPrefix("(") && token.hasSuffix(")") && token.count >= 3 {
    for selection in findMatches(token) {
      let b = selection.bounds(for: pkPage)
      let px = (b.origin.x - pkBox.origin.x) * CGFloat(scale)
      let py = (pkBox.origin.y + pkBox.height - (b.origin.y + b.height)) * CGFloat(scale)
      glyphOut.append([
        "t": token,
        "x": Double(px + b.width * CGFloat(scale) / 2),
        "y": Double(py + b.height * CGFloat(scale) / 2),
      ])
    }
  }

  glyphOut.sort { a, b in
    let ay = a["y"] as! Double
    let by = b["y"] as! Double
    if abs(ay - by) > 2 { return ay < by }
    return (a["x"] as! Double) < (b["x"] as! Double)
  }

  pagesOut.append([
    "width": w,
    "height": h,
    "cropBox": [Double(pkBox.origin.x), Double(pkBox.origin.y), Double(pkBox.width), Double(pkBox.height)],
    "mediaBox": [Double(mediaBox.origin.x), Double(mediaBox.origin.y), Double(mediaBox.width), Double(mediaBox.height)],
    "staves": staffOut,
    "glyphs": glyphOut,
    "warnings": warnings,
  ])
}

let output: [String: Any] = [
  "pdf": pdfPath,
  "scale": scale,
  "pages": pagesOut,
]

guard let data = try? JSONSerialization.data(withJSONObject: output, options: [.sortedKeys]),
      let json = String(data: data, encoding: .utf8) else {
  fail("cannot serialize output")
}
print(json)

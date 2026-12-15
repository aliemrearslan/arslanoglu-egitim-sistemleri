import Foundation
import Vision
import ImageIO
import CoreGraphics

struct LineItem: Codable {
    let text: String
    let confidence: Float
    let bbox: [Double] // [x0, y0, x1, y1] in top-left pixel coordinates
}

struct OcrOutput: Codable {
    let ok: Bool
    let engine: String
    let width: Int
    let height: Int
    let lines: [LineItem]
    let error: String?
}

func emit(_ output: OcrOutput) {
    let encoder = JSONEncoder()
    encoder.outputFormatting = []
    if let data = try? encoder.encode(output), let str = String(data: data, encoding: .utf8) {
        print(str)
    }
}

guard CommandLine.arguments.count >= 2 else {
    emit(OcrOutput(ok: false, engine: "apple-vision-tr", width: 0, height: 0, lines: [], error: "Image path argument required"))
    exit(1)
}

let imagePath = CommandLine.arguments[1]
let imageUrl = URL(fileURLWithPath: imagePath)

guard let imageSource = CGImageSourceCreateWithURL(imageUrl as CFURL, nil),
      let cgImage = CGImageSourceCreateImageAtIndex(imageSource, 0, nil) else {
    emit(OcrOutput(ok: false, engine: "apple-vision-tr", width: 0, height: 0, lines: [], error: "Failed to load image: \(imagePath)"))
    exit(1)
}

let props = CGImageSourceCopyPropertiesAtIndex(imageSource, 0, nil) as? [CFString: Any]
let orientationRaw = (props?[kCGImagePropertyOrientation] as? UInt32) ?? 1
let orientation = CGImagePropertyOrientation(rawValue: orientationRaw) ?? .up

let isRotated = (orientation == .left || orientation == .right || orientation == .leftMirrored || orientation == .rightMirrored)
let imgWidth = isRotated ? cgImage.height : cgImage.width
let imgHeight = isRotated ? cgImage.width : cgImage.height

var results: [LineItem] = []
var ocrError: String? = nil

let request = VNRecognizeTextRequest { req, err in
    if let err = err {
        ocrError = err.localizedDescription
        return
    }
    guard let observations = req.results as? [VNRecognizedTextObservation] else { return }
    for obs in observations {
        guard let candidate = obs.topCandidates(1).first else { continue }
        let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { continue }
        let box = obs.boundingBox
        let x0 = Double(box.origin.x) * Double(imgWidth)
        let x1 = Double(box.origin.x + box.size.width) * Double(imgWidth)
        let y0 = (1.0 - Double(box.origin.y + box.size.height)) * Double(imgHeight)
        let y1 = (1.0 - Double(box.origin.y)) * Double(imgHeight)
        results.append(LineItem(
            text: text,
            confidence: candidate.confidence,
            bbox: [
                (x0 * 10.0).rounded() / 10.0,
                (y0 * 10.0).rounded() / 10.0,
                (x1 * 10.0).rounded() / 10.0,
                (y1 * 10.0).rounded() / 10.0
            ]
        ))
    }
}

request.recognitionLevel = .accurate
request.recognitionLanguages = ["tr-TR", "en-US"]
request.usesLanguageCorrection = true
if #available(macOS 13.0, *) {
    request.revision = VNRecognizeTextRequestRevision3
}

let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
do {
    try handler.perform([request])
} catch {
    emit(OcrOutput(ok: false, engine: "apple-vision-tr", width: imgWidth, height: imgHeight, lines: [], error: error.localizedDescription))
    exit(1)
}

if let err = ocrError {
    emit(OcrOutput(ok: false, engine: "apple-vision-tr", width: imgWidth, height: imgHeight, lines: [], error: err))
    exit(1)
}

emit(OcrOutput(ok: true, engine: "apple-vision-tr", width: imgWidth, height: imgHeight, lines: results, error: nil))

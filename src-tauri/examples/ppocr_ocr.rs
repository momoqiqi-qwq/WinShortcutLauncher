//! 真实识别实测：`cargo run --example ppocr_ocr -- <图片路径>`
//!
//! 只用来人工核对内置引擎认不认得出字，不进主产物。

use shortcut_launcher_lib::ppocr;

fn main() {
  let path = std::env::args().nth(1).expect("用法：ppocr_ocr <图片路径>");
  let started = std::time::Instant::now();
  let image = image::open(&path).expect("打开图片失败").to_rgba8();
  let loaded = started.elapsed();
  let (width, height) = (image.width(), image.height());
  println!("图片 {path} {width}x{height}，解码 {loaded:?}");

  let started = std::time::Instant::now();
  let lines = ppocr::recognize(image.as_raw(), width, height).expect("识别失败");
  println!("识别 {} 行，耗时 {:?}", lines.len(), started.elapsed());
  for (index, line) in lines.iter().enumerate() {
    let boxes = line
      .boxes
      .iter()
      .map(|(text, area)| format!("{text}[{:.0},{:.0},{:.0}x{:.0}]", area.x, area.y, area.width, area.height))
      .collect::<Vec<_>>()
      .join(" | ");
    println!("{index}: {}", line.text);
    println!("   {boxes}");
  }
}

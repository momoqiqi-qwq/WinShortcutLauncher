//! 一次性探针：确认 tract 能解析这两个 PP-OCR ONNX，并打印输入输出形状。
//! 跑法：`cargo run --example ppocr_probe`（放在 examples/ 下，不会进主产物）。

use tract_onnx::prelude::*;

fn describe(name: &str, bytes: &[u8], height: usize, width: usize) -> TractResult<()> {
  let mut cursor = std::io::Cursor::new(bytes);
  let model = tract_onnx::onnx().model_for_read(&mut cursor)?;
  let model = model.with_input_fact(0, f32::fact([1, 3, height, width]).into())?;

  println!("== {name} == ({} bytes, input 1x3x{height}x{width})", bytes.len());
  for (label, ids) in [("inputs", &model.inputs), ("outputs", &model.outputs)] {
    for id in ids.iter() {
      let fact = model.outlet_fact(*id)?;
      println!("  {label} {id:?}: shape={:?} dtype={:?}", fact.shape, fact.datum_type);
    }
  }

  let plan = model.into_optimized()?.into_runnable()?;
  println!("  runnable: ok");
  drop(plan);
  Ok(())
}

fn main() -> TractResult<()> {
  describe("det", include_bytes!("../models/ppocr_det.onnx"), 736, 736)?;
  describe("rec", include_bytes!("../models/ppocr_rec.onnx"), 48, 320)?;
  Ok(())
}

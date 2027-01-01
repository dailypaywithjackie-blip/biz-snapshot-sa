import { useEffect, useId, useState } from "react";
import { canonicalCategory, categoryName } from "@/lib/words";

// Type or choose a category in the chosen language. The app keeps one name for it underneath.
export function CategoryInput({ value, options, en, onChange, className }) {
  const list = useId();
  const [text, setText] = useState(() => categoryName(value, en) || "");
  useEffect(() => { setText((old) => canonicalCategory(old) === value ? old : categoryName(value, en) || ""); }, [value]);
  useEffect(() => { setText(categoryName(value, en) || ""); }, [en]);
  return <><input className={className} list={list} value={text} onChange={(event) => { setText(event.target.value); onChange(canonicalCategory(event.target.value)); }} /><datalist id={list}>{options.map((name) => <option key={name} value={categoryName(name, en)} />)}</datalist></>;
}

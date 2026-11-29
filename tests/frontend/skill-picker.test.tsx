// @vitest-environment jsdom
import "./setup";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { SkillPicker } from "@/components/skills/SkillPicker";
function Picker({ max = 20 }: { max?: number }) { const [value, setValue] = useState<string[]>([]); return <SkillPicker value={value} onChange={setValue} max={max} />; }
test("keyboard alias selection, custom skills, deduplication and chip removal", async () => {
  const user = userEvent.setup(); render(<Picker />); const input = screen.getByRole("combobox", { name: "Skills" });
  await user.type(input, "py{Enter}"); expect(screen.getByRole("button", { name: "Remove Python" })).toBeVisible();
  await user.type(input, "py{Enter}"); expect(screen.getAllByRole("button", { name: /^Remove/ })).toHaveLength(1);
  await user.type(input, "python{Enter}"); expect(screen.getAllByRole("button", { name: "Remove Python" })).toHaveLength(1);
  await user.clear(input); await user.type(input, "Spatial OS"); expect(screen.getByRole("option", { name: "Add 'Spatial OS' as a custom skill" })).toBeVisible();
  await user.keyboard("{Enter}"); expect(screen.getByRole("button", { name: "Remove Spatial OS" })).toBeVisible();
  await user.keyboard("{Backspace}"); expect(screen.queryByRole("button", { name: "Remove Spatial OS" })).not.toBeInTheDocument();
  await user.type(input, "r"); await user.keyboard("{ArrowDown}{ArrowUp}{Enter}"); expect(screen.getAllByRole("button", { name: /^Remove/ })).toHaveLength(2);
});
test("caps selection and keeps removal available", async () => {
  const user = userEvent.setup(); render(<Picker max={1} />); const input = screen.getByRole("combobox");
  await user.type(input, "Python{Enter}"); expect(input).toHaveProperty("readOnly", true); await user.keyboard("{Backspace}"); expect(input).toHaveProperty("readOnly", false); expect(screen.queryByRole("button", { name: "Remove Python" })).not.toBeInTheDocument();
});

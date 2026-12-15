import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import {
  emptyWorkOrderSchedule,
  WorkOrderScheduleFields,
  type WorkOrderScheduleDraft
} from "../components/ui/WorkOrderScheduleFields";
import { calculateScheduleEndDate } from "../utils/workOrderSchedule";

function ScheduleHarness(): JSX.Element {
  const [value, setValue] = useState<WorkOrderScheduleDraft>(emptyWorkOrderSchedule);
  return <WorkOrderScheduleFields value={value} onChange={setValue} />;
}

describe("WorkOrderScheduleFields", () => {
  it("uses UTC calendar days and rejects invalid input dates", () => {
    expect(calculateScheduleEndDate("2026-02-28", 2)).toBe("2026-03-01");
    expect(calculateScheduleEndDate("2026-02-31", 1)).toBeUndefined();
  });

  it("calculates inclusive end dates for quick durations and updates days when the end is adjusted", () => {
    render(<ScheduleHarness />);
    expect(screen.getByLabelText("Fecha de inicio")).toBeVisible();
    expect(screen.getByLabelText("Duración personalizada en días")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: "2026-03-01" } });
    fireEvent.click(screen.getByRole("button", { name: "3 días" }));

    expect(screen.getByLabelText("Fecha de fin (inclusive)")).toHaveValue("2026-03-03");

    fireEvent.change(screen.getByLabelText("Fecha de fin (inclusive)"), { target: { value: "2026-03-05" } });
    expect(screen.getByRole("spinbutton", { name: "Duración personalizada en días" })).toHaveValue(5);
  });
});

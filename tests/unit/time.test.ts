import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  dateKey,
  formatDuration,
  isDateKey,
  startOfWeek,
  zonedToUtc,
} from "@/lib/time";

describe("zonas horarias", () => {
  it("convierte hora de Madrid a UTC en invierno y verano", () => {
    expect(zonedToUtc("2026-12-24", "09:00").toISOString()).toBe("2026-12-24T08:00:00.000Z");
    expect(zonedToUtc("2026-07-01", "09:00").toISOString()).toBe("2026-07-01T07:00:00.000Z");
    expect(zonedToUtc("2026-07-01", "09:00", "Atlantic/Canary").toISOString()).toBe("2026-07-01T08:00:00.000Z");
  });

  it("respeta el cambio de hora de marzo", () => {
    // 29/03/2026: a las 02:00 pasa a ser las 03:00 en Madrid.
    expect(zonedToUtc("2026-03-29", "00:00").toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(zonedToUtc("2026-03-29", "12:00").toISOString()).toBe("2026-03-29T10:00:00.000Z");
  });

  it("calcula el día local de un instante", () => {
    expect(dateKey(new Date("2026-12-24T23:30:00Z"))).toBe("2026-12-25");
    expect(dateKey(new Date("2026-12-24T22:59:00Z"))).toBe("2026-12-24");
  });
});

describe("calendario", () => {
  it("suma días, meses y encuentra el lunes", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-01");
    expect(startOfWeek("2026-12-24")).toBe("2026-12-21");
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21");
  });

  it("valida fechas", () => {
    expect(isDateKey("2026-02-29")).toBe(false);
    expect(isDateKey("2028-02-29")).toBe(true);
    expect(isDateKey("24/12/2026")).toBe(false);
  });

  it("formatea duraciones", () => {
    expect(formatDuration(0)).toBe("0 min");
    expect(formatDuration(45 * 60)).toBe("45 min");
    expect(formatDuration(7 * 3600 + 5 * 60 + 30)).toBe("7 h 05 min");
  });
});

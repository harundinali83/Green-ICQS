"use client";

import { useState } from "react";
import { useI18n } from "#i18n";
import { CardSection } from "@/components/ui/Card";
import { SelectField, TextField } from "@/components/ui/Field";
import { calculateCarbon, CarbonInputSchema } from "@/domain/energy";
import { DEMO_FACTORS, SAVINGS_TARGET } from "@/domain/factors";
import { formatKwh, formatNumber, formatRM } from "@/domain/format";
import { formatFactorValue, kgToTonnes } from "@/domain/savings";

// The carbon calculator (GI-33): kWh and a saving % in; kg and tonnes of CO₂e
// and RM out. Runs in the browser; nothing is stored.

export interface CalculatorPreset {
  id: string;
  label: string;
  kWh: number;
}

const CUSTOM = "custom";

/** Plain digits or correctly grouped thousands, with an optional decimal point. */
const ENTRY = /^-?(\d+|[1-9]\d{0,2}(,\d{3})+)(\.\d+)?$/;

/**
 * "1,000,000" or " 15 " → a number; anything else → NaN, which fails
 * validation. "7,5" is rejected, not read as 75.
 */
export function parseEntry(text: string): number {
  const trimmed = text.trim();
  return ENTRY.test(trimmed) ? Number(trimmed.replace(/,/g, "")) : Number.NaN;
}

function Result({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-control bg-page px-4 py-3">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="m-0 font-display text-xl font-semibold tabular-nums">{value}</dd>
      {detail ? <dd className="m-0 text-[13px] text-muted">{detail}</dd> : null}
    </div>
  );
}

const kg = (value: number) => `${formatNumber(value)} kg CO₂e`;
const tonnes = (value: number) => `${formatNumber(kgToTonnes(value), 1)} tCO₂e`;

export function CarbonCalculator({ presets }: { presets: readonly CalculatorPreset[] }) {
  const { t } = useI18n();
  const [preset, setPreset] = useState(presets[0]?.id ?? CUSTOM);
  const [kWh, setKWh] = useState(presets[0] ? formatNumber(presets[0].kWh) : "");
  const [saving, setSaving] = useState(String(SAVINGS_TARGET.lowerPercent));

  const parsed = CarbonInputSchema.safeParse({ kWh: parseEntry(kWh), savingPercent: parseEntry(saving) });
  const errorFor = (field: string) =>
    parsed.success ? undefined : parsed.error.issues.find((issue) => issue.path[0] === field)?.message;
  const result = parsed.success ? calculateCarbon(parsed.data) : null;

  return (
    <CardSection
      title={t("Carbon calculator")}
      description={t(
        "An estimate at {factor} kg CO₂e/kWh and RM {tariff}/kWh. The ICQS target is a {lower}–{upper}% saving.",
        {
          factor: formatFactorValue(DEMO_FACTORS.gridEmissionFactor.value),
          tariff: formatFactorValue(DEMO_FACTORS.electricityTariff.value),
          lower: SAVINGS_TARGET.lowerPercent,
          upper: SAVINGS_TARGET.upperPercent,
        },
      )}
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] items-start gap-4">
        <SelectField
          label={t("Start from")}
          value={preset}
          onChange={(event) => {
            const chosen = presets.find((p) => p.id === event.target.value);
            setPreset(event.target.value);
            if (chosen) setKWh(formatNumber(chosen.kWh));
          }}
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value={CUSTOM}>{t("My own figure")}</option>
        </SelectField>
        <TextField
          label={t("Electricity use (kWh)")}
          inputMode="decimal"
          value={kWh}
          error={errorFor("kWh")}
          onChange={(event) => {
            setKWh(event.target.value);
            setPreset(CUSTOM);
          }}
        />
        <TextField
          label={t("Saving (%)")}
          inputMode="decimal"
          value={saving}
          error={errorFor("savingPercent")}
          onChange={(event) => setSaving(event.target.value)}
        />
      </div>
      <div aria-live="polite">
        {result ? (
          <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
            <Result label={t("Emissions before saving")} value={kg(result.baselineKgCO2e)} detail={tonnes(result.baselineKgCO2e)} />
            <Result label={t("Emissions avoided")} value={kg(result.savedKgCO2e)} detail={tonnes(result.savedKgCO2e)} />
            <Result label={t("Electricity avoided")} value={formatKwh(result.savedKWh)} />
            <Result label={t("Cost avoided")} value={formatRM(result.savedRM)} />
          </dl>
        ) : (
          <p className="m-0 text-sm text-muted">{t("Correct the fields above to see the result.")}</p>
        )}
      </div>
    </CardSection>
  );
}

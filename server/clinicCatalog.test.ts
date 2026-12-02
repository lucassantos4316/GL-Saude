import { beforeEach, describe, expect, it, vi } from "vitest";

const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }));

vi.mock("@/lib/supabase", () => ({
  supabase: { from: fromMock },
}));

import { listClinicCatalog } from "../client/src/lib/clinicCatalog";

function baseQuery(response: unknown) {
  const query = {
    select: vi.fn(() => query),
    order: vi.fn(async () => response),
  };
  return query;
}

function metadataQuery(response: unknown) {
  const query = {
    select: vi.fn(() => query),
    in: vi.fn(async () => response),
  };
  return query;
}

describe("clinic catalog loading", () => {
  beforeEach(() => fromMock.mockReset());

  it("keeps clinic selection available when optional catalog columns are not migrated", async () => {
    const baseClinics = [
      { id: "clinic-1", name: "Clínica Central", city: "Campo Grande" },
    ];
    fromMock
      .mockReturnValueOnce(baseQuery({ data: baseClinics, error: null }))
      .mockReturnValueOnce(
        metadataQuery({
          data: null,
          error: {
            code: "PGRST204",
            message: "Could not find the address column in the schema cache",
          },
        })
      );

    await expect(listClinicCatalog()).resolves.toEqual({
      clinics: [
        {
          ...baseClinics[0],
          timezone: "America/Sao_Paulo",
          address: null,
          phone: null,
          logo_url: null,
          operating_info: null,
        },
      ],
      extendedMetadataAvailable: false,
    });
  });

  it("includes configured clinic metadata when available", async () => {
    const baseClinics = [
      { id: "clinic-1", name: "Clínica Central", city: "Campo Grande" },
    ];
    fromMock
      .mockReturnValueOnce(baseQuery({ data: baseClinics, error: null }))
      .mockReturnValueOnce(
        metadataQuery({
          data: [
            {
              id: "clinic-1",
              timezone: "America/Campo_Grande",
              address: "Rua A, 10",
              phone: "67999990000",
              logo_url: null,
              operating_info: "Segunda a sexta",
            },
          ],
          error: null,
        })
      );

    const result = await listClinicCatalog();
    expect(result.extendedMetadataAvailable).toBe(true);
    expect(result.clinics[0]).toMatchObject({
      id: "clinic-1",
      timezone: "America/Campo_Grande",
      address: "Rua A, 10",
      phone: "67999990000",
      operating_info: "Segunda a sexta",
    });
  });

  it("surfaces non-schema errors instead of hiding clinic loading failures", async () => {
    fromMock.mockReturnValueOnce(
      baseQuery({
        data: null,
        error: { code: "42501", message: "permission denied" },
      })
    );

    await expect(listClinicCatalog()).rejects.toMatchObject({
      code: "42501",
    });
  });
});

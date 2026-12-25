import { adminMutate } from "../adminFetch";

const antwort = (body: unknown) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 422, json: async () => body }) as unknown as typeof fetch;
};

it.each([
  [{ detail: "Unbekannte Modulkürzel" }, "Unbekannte Modulkürzel"],
  [{ detail: [{ loc: ["body", "regelwerk", "noten"], msg: "fehlt" }] }, "regelwerk.noten: fehlt"],
  [null, "422"],
])("AdminError macht %j lesbar", async (body, detail) => {
  antwort(body);
  await expect(adminMutate("x", "PATCH")).rejects.toMatchObject({ message: "422", detail });
});

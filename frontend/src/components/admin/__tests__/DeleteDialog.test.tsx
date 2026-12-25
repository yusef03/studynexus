import { fireEvent, screen } from "@testing-library/react";
import { useAdminSession } from "@/hooks/useAdminSession";
import { renderApp } from "@/test/render";
import { DeleteDialog } from "../DeleteDialog";

jest.mock("@/hooks/useAdminSession", () => ({ useAdminSession: jest.fn() }));
const sitzung = (isActive: boolean) => (useAdminSession as jest.Mock).mockReturnValue({ isActive });
const zeige = () => {
  const props = { onClose: jest.fn(), onConfirm: jest.fn() };
  renderApp(<DeleteDialog open entityName="Physik" {...props} />, "en");
  return props;
};
const eingabe = () => screen.getByRole("textbox");

it("löscht erst, wenn das Wort genau stimmt", () => {
  sitzung(true);
  const { onConfirm, onClose } = zeige();
  const knopf = screen.getAllByRole("button").find((b) => b.className.includes("bg-red-600"))!;
  expect(screen.getByRole("dialog")).toHaveTextContent("Physik");
  fireEvent.change(eingabe(), { target: { value: "falsch" } });
  expect(knopf).toBeDisabled();
  fireEvent.change(eingabe(), { target: { value: eingabe().getAttribute("placeholder") } });
  fireEvent.click(knopf);
  expect(onConfirm).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onClose).toHaveBeenCalled();
});

it("bleibt ohne Admin-Sitzung gesperrt", () => {
  sitzung(false);
  zeige();
  fireEvent.change(eingabe(), { target: { value: eingabe().getAttribute("placeholder") } });
  expect(screen.getByRole("alert")).toBeInTheDocument();
  expect(screen.getAllByRole("button").find((b) => b.className.includes("bg-red-600"))).toBeDisabled();
});

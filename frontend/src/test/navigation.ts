/** Ersatz für next/navigation: jest.mock("next/navigation", () => jest.requireActual("@/test/navigation")) */
export const router = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn() };
export const useRouter = () => router;
export const usePathname = jest.fn(() => "/de/dashboard");
export const useParams = () => ({});

import { LoginForm } from "../forms";
export const metadata = { title: "Log in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Welcome back</h1>
      <LoginForm next={next} />
    </>
  );
}

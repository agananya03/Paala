// Same heading block on every content page.
export default function PageIntro({ title, intro }: { title: string; intro: string }) {
  return (
    <div className="night-text py-4 text-white">
      <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-2xl text-base leading-7 text-white/80">{intro}</p>
    </div>
  );
}

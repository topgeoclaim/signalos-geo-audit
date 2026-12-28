import { FAQ } from "@/lib/faq";

export function Faq() {
  return (
    <section className="mt-20 print:hidden" aria-labelledby="faq">
      <h2 id="faq" className="text-xl font-bold">Questions and answers</h2>
      <dl className="mt-6 grid gap-8">
        {FAQ.map(({ question, answer }) => (
          <div key={question} className="grid gap-2 sm:grid-cols-[1fr_2fr] sm:gap-8">
            <dt className="font-semibold text-balance">{question}</dt>
            <dd><p className="max-w-2xl text-muted">{answer}</p></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

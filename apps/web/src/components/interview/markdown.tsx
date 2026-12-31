import type { ComponentProps } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const link = ({ href, children }: ComponentProps<'a'>) => <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline">{children}</a>;
const components = {
  a: link,
  p: ({ children }: ComponentProps<'p'>) => <p className="whitespace-pre-line">{children}</p>,
  ul: ({ children }: ComponentProps<'ul'>) => <ul className="grid list-disc gap-1 pl-5">{children}</ul>,
  ol: ({ children }: ComponentProps<'ol'>) => <ol className="grid list-decimal gap-1 pl-5">{children}</ol>,
  // Wide code and tables scroll on their own, so they need to be reachable by keyboard.
  pre: ({ children }: ComponentProps<'pre'>) => <pre tabIndex={0} className="overflow-x-auto rounded-control bg-wash p-4 text-sm leading-relaxed">{children}</pre>,
  code: ({ children }: ComponentProps<'code'>) => <code className="font-mono text-[0.9em]">{children}</code>,
  table: ({ children }: ComponentProps<'table'>) => <div tabIndex={0} className="overflow-x-auto"><table className="w-full border-collapse text-left text-base">{children}</table></div>,
  th: ({ children }: ComponentProps<'th'>) => <th className="border-b border-field px-3 py-2 font-semibold">{children}</th>,
  td: ({ children }: ComponentProps<'td'>) => <td className="border-b border-line px-3 py-2">{children}</td>,
};

/** Raw HTML is never rendered, and images are left out so a message cannot call another server. */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="grid gap-3 [overflow-wrap:anywhere]">
      <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={['img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'input']} unwrapDisallowed components={components}>{text}</ReactMarkdown>
    </div>
  );
}

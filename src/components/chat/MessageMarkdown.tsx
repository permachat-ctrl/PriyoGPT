import { Children, isValidElement, memo, type ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MessageCopyButton } from './MessageCopyButton';

function MessageCodeBlock({ children }: { children?: ReactNode }) {
  const code = Children.toArray(children)[0];
  const props = isValidElement<{ children?: string; className?: string }>(code) ? code.props : {};
  const language = props.className?.match(/(?:^|\s)language-([^\s]+)/)?.[1].slice(0, 32) || 'Code';
  return (
    <div className="message-code-block">
      <div className="message-code-toolbar">
        <span>{language}</span>
        <MessageCopyButton text={props.children ?? ''} label="Copy code" />
      </div>
      <pre tabIndex={0} aria-label={`${language} code`}>
        {children}
      </pre>
    </div>
  );
}

const components: Components = {
  h1: ({ children }) => <h2>{children}</h2>,
  pre: ({ children }) => <MessageCodeBlock>{children}</MessageCodeBlock>,
  a: ({ href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // Keep generated images from issuing requests or shifting the conversation as they load.
  img: ({ alt }) => <span className="message-image-alt">{alt}</span>,
  table: ({ children }) => (
    <div className="message-table-wrap" role="region" aria-label="Response table" tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
};
const plugins = [remarkGfm];

export const MessageMarkdown = memo(function MessageMarkdown({
  content,
  typing = false,
}: {
  content: string;
  typing?: boolean;
}) {
  return (
    <div className="message-markdown" data-typing={typing ? 'true' : undefined}>
      <Markdown remarkPlugins={plugins} components={components}>
        {content}
      </Markdown>
    </div>
  );
});

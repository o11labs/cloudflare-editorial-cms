import { mergeAttributes, Node } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo,
  Video,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Media } from "~/db/schema";
import { resolveVideoEmbed } from "~/lib/article-format";
import { MediaPickerModal } from "./MediaPickerModal";

const ImageNode = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      title: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "img[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "img",
      mergeAttributes(HTMLAttributes, {
        class: "my-4 max-w-full h-auto rounded-lg",
      }),
    ];
  },
});

const VideoNode = Node.create({
  name: "video",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      title: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "video[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "video",
      mergeAttributes(HTMLAttributes, {
        controls: "",
        class: "my-6 w-full rounded-lg border border-zinc-200 bg-black",
      }),
    ];
  },
});

const EmbedNode = Node.create({
  name: "embed",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      title: { default: "Embedded media" },
    };
  },
  parseHTML() {
    return [{ tag: "iframe[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      {
        class:
          "my-6 aspect-video w-full overflow-hidden rounded-lg border border-zinc-200",
      },
      [
        "iframe",
        mergeAttributes(HTMLAttributes, {
          class: "h-full w-full border-0",
          allowfullscreen: "true",
        }),
      ],
    ];
  },
});

export interface RichEditorValue {
  json: string;
  html: string;
}

interface RichEditorProps {
  initialJson?: string;
  initialHtml?: string;
  mediaItems?: Media[];
  onChange: (value: RichEditorValue) => void;
  placeholder?: string;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function parseInitialContent(
  initialJson?: string,
  initialHtml?: string,
): Record<string, unknown> | string {
  if (initialJson && initialJson.trim()) {
    try {
      const parsed = JSON.parse(initialJson) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && parsed.type === "doc") {
        return parsed;
      }
    } catch {
      // Fallback to HTML below
    }
  }
  return initialHtml || "<p></p>";
}

function ToolbarButton({
  active = false,
  disabled = false,
  onClick,
  title,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-sm transition ${
        active
          ? "bg-zinc-950 text-white"
          : "text-zinc-700 hover:bg-zinc-200 hover:text-zinc-950"
      } disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {children}
    </button>
  );
}

export function RichEditor({
  initialJson,
  initialHtml,
  mediaItems = [],
  onChange,
}: RichEditorProps) {
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [embedPromptOpen, setEmbedPromptOpen] = useState(false);
  const [embedUrl, setEmbedUrl] = useState("");
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: {
          openOnClick: false,
          HTMLAttributes: {
            rel: "noopener noreferrer nofollow",
          },
        },
      }),
      ImageNode,
      VideoNode,
      EmbedNode,
    ],
    content: parseInitialContent(initialJson, initialHtml),
    editorProps: {
      attributes: {
        class:
          "prose-editorial min-h-[380px] px-5 py-4 focus:outline-none text-start",
      },
    },
    onUpdate({ editor: current }) {
      onChange({
        json: JSON.stringify(current.getJSON()),
        html: current.getHTML(),
      });
    },
  });

  function handleInsertMedia(item: Media) {
    if (!editor) return;
    if (item.mimeType.startsWith("video/")) {
      editor
        .chain()
        .focus()
        .insertContent({
          type: "video",
          attrs: { src: item.url, title: item.filename },
        })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .insertContent({
          type: "image",
          attrs: {
            src: item.url,
            alt: item.altText || item.filename,
            title: item.caption || "",
          },
        })
        .run();
    }
  }

  function handleInsertEmbed() {
    if (!editor || !embedUrl.trim()) return;
    const resolved = resolveVideoEmbed(embedUrl.trim());
    const targetSrc = resolved ? resolved.src : embedUrl.trim();
    if (!isSafeHttpUrl(targetSrc)) {
      setEmbedError("Please enter a valid http:// or https:// URL.");
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent({
        type: "embed",
        attrs: { src: targetSrc, title: "Embedded media" },
      })
      .run();
    setEmbedUrl("");
    setEmbedError(null);
    setEmbedPromptOpen(false);
  }

  function handleApplyLink() {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
      setLinkUrl("");
      setLinkError(null);
      setLinkPromptOpen(false);
      return;
    }
    if (!isSafeHttpUrl(trimmed)) {
      setLinkError("Please enter a valid http:// or https:// URL.");
      return;
    }
    editor.chain().focus().setLink({ href: trimmed }).run();
    setLinkUrl("");
    setLinkError(null);
    setLinkPromptOpen(false);
  }

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-300 bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-zinc-200 bg-zinc-50 px-3 py-2">
        <ToolbarButton
          title="Bold"
          active={editor?.isActive("bold")}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Italic"
          active={editor?.isActive("italic")}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Underline"
          active={editor?.isActive("underline")}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Strikethrough"
          active={editor?.isActive("strike")}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-zinc-300" />

        <ToolbarButton
          title="Heading 2"
          active={editor?.isActive("heading", { level: 2 })}
          disabled={!editor}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          <Heading2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Heading 3"
          active={editor?.isActive("heading", { level: 3 })}
          disabled={!editor}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 3 }).run()
          }
        >
          <Heading3 className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-zinc-300" />

        <ToolbarButton
          title="Bullet List"
          active={editor?.isActive("bulletList")}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Ordered List"
          active={editor?.isActive("orderedList")}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Blockquote"
          active={editor?.isActive("blockquote")}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Code Block"
          active={editor?.isActive("codeBlock")}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
        >
          <Code className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Divider"
          disabled={!editor}
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
        >
          <Minus className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-zinc-300" />

        <ToolbarButton
          title="Insert Link"
          active={editor?.isActive("link")}
          disabled={!editor}
          onClick={() => {
            const existing = editor?.getAttributes("link").href as
              | string
              | undefined;
            setLinkUrl(existing ?? "");
            setLinkPromptOpen((v) => !v);
            setEmbedPromptOpen(false);
          }}
        >
          <LinkIcon className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Insert Image from R2"
          disabled={!editor}
          onClick={() => setMediaModalOpen(true)}
        >
          <ImageIcon className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Insert Video / Social Embed"
          disabled={!editor}
          onClick={() => {
            setEmbedPromptOpen((v) => !v);
            setLinkPromptOpen(false);
          }}
        >
          <Video className="h-4 w-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-zinc-300" />

        <ToolbarButton
          title="Undo"
          disabled={!editor || !editor.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="Redo"
          disabled={!editor || !editor.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo className="h-4 w-4" />
        </ToolbarButton>
      </div>

      {linkPromptOpen && (
        <div className="space-y-1.5 border-b border-zinc-200 bg-zinc-50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setLinkError(null);
              }}
              placeholder="https://example.com/story"
              className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs focus:border-zinc-950 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleApplyLink}
              className="rounded-md bg-zinc-950 px-3 py-1 text-xs font-semibold text-white"
            >
              Apply Link
            </button>
            <button
              type="button"
              onClick={() => {
                setLinkPromptOpen(false);
                setLinkError(null);
              }}
              className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600"
            >
              Cancel
            </button>
          </div>
          {linkError && (
            <p className="text-xs text-red-600" role="alert">
              {linkError}
            </p>
          )}
        </div>
      )}

      {embedPromptOpen && (
        <div className="space-y-1.5 border-b border-zinc-200 bg-zinc-50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              value={embedUrl}
              onChange={(e) => {
                setEmbedUrl(e.target.value);
                setEmbedError(null);
              }}
              placeholder="Paste YouTube, Vimeo, X, or embed URL..."
              className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs focus:border-zinc-950 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleInsertEmbed}
              className="rounded-md bg-zinc-950 px-3 py-1 text-xs font-semibold text-white"
            >
              Insert Embed
            </button>
            <button
              type="button"
              onClick={() => {
                setEmbedPromptOpen(false);
                setEmbedError(null);
              }}
              className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600"
            >
              Cancel
            </button>
          </div>
          {embedError && (
            <p className="text-xs text-red-600" role="alert">
              {embedError}
            </p>
          )}
        </div>
      )}

      <EditorContent editor={editor} />

      <MediaPickerModal
        isOpen={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        onSelect={handleInsertMedia}
        initialMedia={mediaItems}
        title="Insert Media into Article"
      />
    </div>
  );
}

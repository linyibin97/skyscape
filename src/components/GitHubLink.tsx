import { ArrowUpRight, Star } from 'lucide-react';

export function GitHubLink() {
  return (
    <a
      href="https://github.com/linyibin97/skyscape"
      target="_blank"
      rel="noopener noreferrer"
      className="handmade-btn-secondary handmade-btn-sm group min-h-11 shrink-0 whitespace-nowrap"
    >
      <Star aria-hidden="true" className="h-4 w-4 text-[#8a6030] group-hover:fill-[#d4a373]" />
      在 GitHub 上查看 SkyScape
      <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">（新标签页打开）</span>
    </a>
  );
}

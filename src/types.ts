export interface WritingBlock {
  id: string;
  content: string;
  type: 'paragraph' | 'heading' | 'list-item';
}

export interface Suggestion {
  id: string;
  targetBlockId: string;
  originalText: string;
  suggestedText: string;
  comment: string;
  type: 'proactive' | 'requested';
}

export interface AppState {
  blocks: WritingBlock[];
  suggestions: Suggestion[];
  isGenerating: boolean;
  activeFileContext: { name: string; data: string; mimeType: string }[];
}

export type TOllamaRole = 'system' | 'user' | 'assistant';

export interface IOllamaMessage {
  role: TOllamaRole;
  content: string;
}

/** Body of POST /api/chat, minus what chat() always sets (stream: false, think: false, the options). */
export interface IOllamaChatRequest {
  model: string;
  messages: IOllamaMessage[];
  /** JSON Schema the answer must follow (Ollama structured outputs). */
  format: object;
}

/** RFC 9457 problem details, plus the engine's return code (-1 = not from the engine). */
export interface IProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  engineCode: number;
}

export const NOT_FROM_ENGINE = -1;

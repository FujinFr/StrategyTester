/** RFC 9457 problem details. */
export interface IProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
}

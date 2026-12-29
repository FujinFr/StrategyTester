// Card — a bordered surface with an optional title: one block of a page.
import { Paper, Typography } from '@mui/material';
import './Card.css';

export interface CardProps {
  title?: string;
  children: React.ReactNode;
}

export function Card({ title, children }: CardProps) {
  return (
    <Paper className="st-card">
      {title && <Typography component="h2" className="st-card__title">{title}</Typography>}
      {children}
    </Paper>
  );
}

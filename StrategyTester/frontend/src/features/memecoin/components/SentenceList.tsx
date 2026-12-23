// SentenceList — a titled list of sentences; renders nothing when there is none.
import { Box, List, ListItem, Typography } from '@mui/material';
import { useId } from 'react';

export interface SentenceListProps {
  title: string;
  sentences: string[];
}

export function SentenceList({ title, sentences }: SentenceListProps) {
  const headingId: string = useId();
  if (sentences.length === 0) return null;
  return (
    <Box>
      <Typography id={headingId} component="h3" className="st-overline">{title}</Typography>
      <List dense disablePadding aria-labelledby={headingId} sx={{ listStyle: 'disc', pl: 3 }}>
        {sentences.map((sentence, index) => <ListItem key={`${index}-${sentence}`} disablePadding sx={{ display: 'list-item' }}>{sentence}</ListItem>)}
      </List>
    </Box>
  );
}

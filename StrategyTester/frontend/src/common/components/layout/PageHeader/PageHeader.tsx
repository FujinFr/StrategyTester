// PageHeader — page title block: small mono overline, title, subtitle, optional actions.
import { Box, Stack, Typography } from '@mui/material';
import './PageHeader.css';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Small uppercase line above the title (section name). */
  overline?: string;
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, overline, actions }: PageHeaderProps) {
  return (
    <Stack className="st-page-header" direction={{ xs: 'column', sm: 'row' }} spacing={2}
      sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-end' } }}>
      <Box>
        {overline && <span className="st-overline">{overline}</span>}
        <Typography variant="h1" className="st-page-header__title">{title}</Typography>
        {subtitle && <Typography className="st-page-header__subtitle">{subtitle}</Typography>}
      </Box>
      {actions && <Box>{actions}</Box>}
    </Stack>
  );
}

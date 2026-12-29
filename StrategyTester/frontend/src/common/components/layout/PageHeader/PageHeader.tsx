// PageHeader — page title block: title, subtitle, optional actions. Where the page sits is the top bar's job.
import { Box, Stack, Typography } from '@mui/material';
import './PageHeader.css';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <Stack className="st-page-header" direction={{ xs: 'column', md: 'row' }} spacing={2}
      sx={{ justifyContent: 'space-between', alignItems: { md: 'flex-end' } }}>
      <Box>
        <Typography variant="h1" className="st-page-header__title">{title}</Typography>
        {subtitle && <Typography className="st-page-header__subtitle">{subtitle}</Typography>}
      </Box>
      {actions && <Box>{actions}</Box>}
    </Stack>
  );
}

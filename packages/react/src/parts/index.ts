import type { Parts } from '../context.ts'
import {
  Button,
  Checkbox,
  DateInput,
  MultiSelect,
  NumberInput,
  Segmented,
  Select,
  Slider,
  TextInput,
  Toggle,
} from './controls.tsx'
import { Chart, Graph, List, Meter, Stat, Steps, Table, Timeline } from './data.tsx'
import { Box, Col, Details, Divider, Grid, Panel, Row, Tab, Tabs } from './layout.tsx'
import { Frame, Image } from './media.tsx'
import { Badge, Callout, Link, Text } from './text.tsx'

/** The components of the standard catalog. */
export const standardParts: Parts = {
  Row,
  Col,
  Grid,
  Panel,
  Box,
  Tabs,
  Tab,
  Details,
  Divider,
  Text,
  Badge,
  Link,
  Callout,
  Stat,
  Chart,
  Graph,
  Table,
  List,
  Timeline,
  Steps,
  Meter,
  Image,
  Frame,
  Slider,
  Segmented,
  Select,
  MultiSelect,
  Toggle,
  Checkbox,
  NumberInput,
  TextInput,
  DateInput,
  Button,
}

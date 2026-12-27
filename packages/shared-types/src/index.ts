// dbt artifact schemas
export type {
  ArtifactVersions,
  ColumnDownstreamDependency,
  ColumnEdge,
  ColumnLineageData,
  ColumnLineageDependency,
} from "./artifacts.js";

// Docglow model/source/exposure/metric types
export type {
  CatalogStats,
  ColumnInsights,
  ColumnProfile,
  ColumnTest,
  DocglowColumn,
  DocglowExposure,
  DocglowMetric,
  DocglowModel,
  DocglowResource,
  DocglowSource,
  HistogramBin,
  LastRun,
  TestResult,
  TopValue,
} from "./models.js";

// Project-wide test catalog (Tests dashboard)
export type {
  ProjectTest,
  ProjectTestStatus,
  TestSeverity,
  TestsData,
  TestSummary,
} from "./tests.js";

// Health scoring types
export type {
  ComplexityData,
  ComplexityModel,
  CoverageData,
  CoverageMetric,
  HealthData,
  HealthScore,
  NamingData,
  NamingViolation,
  OrphanModel,
  UndocumentedModel,
} from "./health.js";

// Lineage and search types
export type {
  LayerDefinition,
  LineageData,
  LineageEdge,
  LineageNode,
  ResourceType,
  SearchEntry,
  TestStatus,
} from "./lineage.js";

// ERD relationship types
export type {
  ErdEndpoint,
  ErdInferenceSource,
  ErdKind,
  ErdRelationship,
  ErdSeverity,
  ErdStatus,
  RelationshipSummary,
} from "./erd.js";

// Site data (docglow-data.json) types
export type {
  AiCompactModel,
  AiCompactSource,
  AiContext,
  AiHealthSummary,
  DocglowData,
  DocglowMetadata,
  ErdLineEnds,
  ErdUiConfig,
  HostedFeatures,
  LineageBadgeAbbreviation,
  LineageBadgeConfig,
  LineageBadgeHoverDetail,
  UiConfig,
} from "./site.js";

// Cloud / billing types and constants
export type {
  HealthGrade,
  HealthGradeThreshold,
  PlanLimits,
  PlanTier,
  PublishResult,
  PublishStatus,
  PublishStatusResponse,
} from "./cloud.js";

export { gradeFromScore, HEALTH_GRADE_THRESHOLDS, PLAN_LIMITS } from "./cloud.js";

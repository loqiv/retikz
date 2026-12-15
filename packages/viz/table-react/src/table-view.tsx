import type { CompositeArtifact } from '@retikz/core';
import type { ExternalDatasets } from '@retikz/data';
import { Layout } from '@retikz/react';
import { isRootTableArtifact } from '@retikz/table';
import type { InputTableEmbed } from '@retikz/table-vanilla';
import { tableInputEmbedAdapter } from '@retikz/table-vanilla';
import type { InputEmbedAdapter } from '@retikz/vanilla';
import type { FC } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { TableDisplayName } from './display-name';
import { RetikzTableReactError } from './error';
import type { ReactTableRuntime } from './table-runtime';
import { mergeTableThemeDefinitions, useTableThemeDefinitions } from './theme-context';

const CAPTURE_ARTIFACTS_RECONCILER = Object.freeze({ shouldCaptureArtifacts: true });

const serializedTableKeyCache = new WeakMap<object, string>();

const getOrCreateSerializedTableKey = (table: InputTableEmbed['table']): string => {
  const cached = serializedTableKeyCache.get(table);
  if (cached !== undefined) return cached;
  const serialized = JSON.stringify(table);
  serializedTableKeyCache.set(table, serialized);
  return serialized;
};

/** 供 React `<Layout>` 识别的内部表格嵌入桥接组件类型 */
type TableRuntimeEmbedComponent = FC<InputTableEmbed> & {
  isTier2Embeddable: true;
  inputEmbedAdapter: InputEmbedAdapter<InputTableEmbed>;
};

const TableRuntimeEmbed = (() => null) as unknown as TableRuntimeEmbedComponent;
TableRuntimeEmbed.displayName = TableDisplayName.TableRuntimeEmbed;
TableRuntimeEmbed.isTier2Embeddable = true;
TableRuntimeEmbed.inputEmbedAdapter = tableInputEmbedAdapter;

/** 三个表格组件复用的独立渲染视图，负责接线 `<Layout>`、环境主题定义与清单变更通知 */
export const TableRuntimeView: FC<Readonly<{ runtime: ReactTableRuntime }>> = ({ runtime }) => {
  const { table, lowerOptions, composites, onManifest, display, datasetReference, datasetSource, preparedData } =
    runtime;
  const {
    nodeDistance,
    fontSize,
    lowerTex,
    shapes,
    boundaries,
    clips,
    arrows,
    patterns,
    paths,
    themeDefinitions,
    ...hostProps
  } = display;
  const [tableSnapshot, setTableSnapshot] = useState<{
    source: InputTableEmbed['table'];
    stable: InputTableEmbed['table'];
    key?: string;
  }>(() => ({ source: table, stable: table }));
  let stableTable = tableSnapshot.stable;
  if (tableSnapshot.source !== table) {
    const previousKey = tableSnapshot.key ?? getOrCreateSerializedTableKey(tableSnapshot.stable);
    const nextKey = getOrCreateSerializedTableKey(table);
    if (nextKey === previousKey) {
      if (tableSnapshot.key === undefined) {
        setTableSnapshot({ source: table, stable: tableSnapshot.stable, key: previousKey });
      }
      stableTable = tableSnapshot.stable;
    } else {
      setTableSnapshot({ source: table, stable: table, key: nextKey });
      stableTable = table;
    }
  }

  const stableDatasets = useMemo<ExternalDatasets>(
    () =>
      datasetReference === undefined
        ? (datasetSource as ExternalDatasets)
        : { [datasetReference]: datasetSource as ExternalDatasets[string] },
    [datasetReference, datasetSource],
  );

  const {
    formatterDefinitions,
    presentationDefinitions,
    structureDefinitions,
    tableThemeDefinitions,
    visualScaleDefinitions,
    formatDefinitions,
    fieldOrderDefinitions,
    transformDefinitions,
    statisticsReducerDefinitions,
    rowSelectorDefinitions,
    regressionDefinitions,
    transformImplementations,
    statisticsReducerImplementations,
    rowSelectorImplementations,
    regressionImplementations,
  } = lowerOptions;

  const ambientTableThemeDefinitions = useTableThemeDefinitions();
  const effectiveTableThemeDefinitions = useMemo(
    () => mergeTableThemeDefinitions(ambientTableThemeDefinitions, tableThemeDefinitions),
    [ambientTableThemeDefinitions, tableThemeDefinitions],
  );

  const stableLowerOptions = useMemo(
    () => ({
      ...(formatterDefinitions === undefined ? {} : { formatterDefinitions }),
      ...(presentationDefinitions === undefined ? {} : { presentationDefinitions }),
      ...(structureDefinitions === undefined ? {} : { structureDefinitions }),
      ...(visualScaleDefinitions === undefined ? {} : { visualScaleDefinitions }),
      ...(effectiveTableThemeDefinitions === undefined
        ? {}
        : { tableThemeDefinitions: effectiveTableThemeDefinitions }),
      formatDefinitions,
      fieldOrderDefinitions,
      transformDefinitions,
      statisticsReducerDefinitions,
      rowSelectorDefinitions,
      regressionDefinitions,
      transformImplementations,
      statisticsReducerImplementations,
      rowSelectorImplementations,
      regressionImplementations,
    }),
    [
      effectiveTableThemeDefinitions,
      formatterDefinitions,
      presentationDefinitions,
      structureDefinitions,
      visualScaleDefinitions,
      formatDefinitions,
      fieldOrderDefinitions,
      transformDefinitions,
      statisticsReducerDefinitions,
      rowSelectorDefinitions,
      regressionDefinitions,
      transformImplementations,
      statisticsReducerImplementations,
      rowSelectorImplementations,
      regressionImplementations,
    ],
  );

  const input = useMemo<InputTableEmbed>(
    () => ({
      table: stableTable,
      ...(preparedData === undefined ? { datasets: stableDatasets } : { preparedData }),
      lowerOptions: stableLowerOptions,
      composites,
    }),
    [composites, stableDatasets, stableLowerOptions, stableTable, preparedData],
  );
  const inputChild = useMemo(() => <TableRuntimeEmbed {...input} />, [input]);

  const onManifestRef = useRef(onManifest);
  useEffect(() => {
    onManifestRef.current = onManifest;
  }, [onManifest]);

  const notifiedManifestRef = useRef<{ value: unknown; key: string }>();
  const handleArtifacts = useCallback((artifacts: ReadonlyArray<CompositeArtifact>): void => {
    const matches = artifacts.filter(isRootTableArtifact);
    if (matches.length !== 1) {
      throw new RetikzTableReactError(
        `table react: standalone Table expected exactly one root table.table artifact, received ${matches.length}`,
      );
    }

    const manifest = matches[0].value;
    if (notifiedManifestRef.current?.value === manifest) return;
    const manifestKey = JSON.stringify(manifest);
    if (notifiedManifestRef.current?.key === manifestKey) {
      notifiedManifestRef.current.value = manifest;
      return;
    }

    notifiedManifestRef.current = { value: manifest, key: manifestKey };
    onManifestRef.current?.(manifest);
  }, []);

  const compile = useMemo(() => {
    if (
      nodeDistance === undefined &&
      fontSize === undefined &&
      lowerTex === undefined &&
      shapes === undefined &&
      boundaries === undefined &&
      clips === undefined &&
      arrows === undefined &&
      patterns === undefined &&
      paths === undefined &&
      themeDefinitions === undefined
    ) {
      return undefined;
    }

    return {
      nodeDistance,
      fontSize,
      lowerTex,
      shapes,
      boundaries,
      clips,
      arrows,
      patterns,
      paths,
      themeDefinitions,
    };
  }, [arrows, boundaries, clips, fontSize, lowerTex, nodeDistance, paths, patterns, shapes, themeDefinitions]);

  return (
    <Layout
      reconciler={onManifest === undefined ? undefined : CAPTURE_ARTIFACTS_RECONCILER}
      onArtifacts={onManifest === undefined ? undefined : handleArtifacts}
      {...hostProps}
      compile={compile}
    >
      {inputChild}
    </Layout>
  );
};

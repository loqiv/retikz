/** 判断稀疏默认值是否声明了字段；显式清除值也属于声明 */
export const hasDefaultFields = (value: object): boolean => Object.keys(value).length > 0;

/** 指明空配置所属的表格默认值区域 */
export const missingDefaultFields = (label: string): string => `${label} must contain at least one field.`;

interface SystemAccess {
  canMenu: (path: string) => boolean;
  canButton: (key: string) => boolean;
}

/** A management control requires both the page and its catalog button grant. */
export function canSystemControl(access: SystemAccess, resource: string, control: string) {
  return access.canMenu(`/system/${resource}`) && access.canButton(`admin:btn:system:${resource}:${control}`);
}

export function isAppUpdateRequired(installedBuild, minimumBuild) {
  const toBuildNumber = (value) => {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) {
      return null;
    }

    const build = Number(value);
    return Number.isSafeInteger(build) && build >= 0 ? build : null;
  };
  const installed = toBuildNumber(installedBuild);
  const minimum = toBuildNumber(minimumBuild);

  return installed !== null && minimum !== null && minimum > installed;
}

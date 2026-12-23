type CoursePicture = `course-${string}`;

/** A small drawing from the approved screens. Decoration only, so it has no description. */
export function Picture({
  name,
  size = 84,
}: {
  name:
    | 'camera'
    | 'copy'
    | 'drafts'
    | 'envelope'
    | 'location'
    | 'publishing'
    | 'shield'
    | CoursePicture;
  size?: number;
}) {
  return (
    // The words beside it come first, also on a slow connection.
    <img
      src={`/pictures/${name}.svg`}
      alt=""
      width={size}
      height={size}
      className="shrink-0"
      fetchPriority="low"
    />
  );
}

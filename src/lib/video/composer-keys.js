// Share one keyboard path across the home composer, creation form and follow-up chat.
// keyCode 229 covers browsers that end composition immediately before dispatching Enter.
export function sendOnEnter(event, submit) {
  if (event.defaultPrevented || event.key !== "Enter" || event.shiftKey || event.altKey ||
      event.nativeEvent?.isComposing || event.isComposing || event.keyCode === 229 || event.nativeEvent?.keyCode === 229) return;
  event.preventDefault();
  if (!event.repeat && !event.currentTarget.disabled) {
    if (submit) submit();
    else event.currentTarget.form?.requestSubmit();
  }
}

# Security

Programs written by a language model run in front of people here, so we take every way around the protection seriously. [What is protected, and what is not](docs/security.md) says what we promise.

## Report something

Please do not open a public issue. Use **Report a vulnerability** under the "Security" tab of this repository, which only the maintainers can read.

Tell us what you did and what happened. A document that shows it, or a few lines of code, helps most. You will hear from us within a week. When there is a fix, we publish it together with a description, and name you if you like.

Of special interest:

- code from a document that runs outside of the sandbox
- a document that draws something that is not registered, or reaches the page around it
- data that leaves without a click, or in a way people cannot see
- a request that gets past `allowOrigin`, or into the settings of the city example
- a way for a web page to make the model do more than write a wrong answer

Not a vulnerability by itself: an answer that is wrong or misleading. Please open an ordinary issue for that.

## Versions

Fixes go into the latest version. Before 1.0, older ones do not get any.

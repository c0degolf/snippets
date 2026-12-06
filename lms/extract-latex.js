// MathJax가 script[type^="math/tex"]에 보관한 TeX 원문을 출력합니다.
(() => {
  const elements = document.querySelectorAll('script[type^="math/tex"]');
  const mathTexts = Array.from(elements, element => element.textContent.trim());
  console.log(mathTexts);
})();

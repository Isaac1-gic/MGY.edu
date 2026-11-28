'use strict';

(() => {
    const form = document.getElementById('courseApplicationForm');
    const ageInput = document.getElementById('age');
    const guardianSection = document.getElementById('guardianSection');
    const guardianName = document.getElementById('guardianName');
    const guardianPhone = document.getElementById('guardianPhone');
    const guardianConsent = document.getElementById('guardianConsent');
    const formMessage = document.getElementById('formMessage');
    const jsonResult = document.getElementById('jsonResult');
    const jsonOutput = document.getElementById('jsonOutput');
    const resultMessage = document.getElementById('resultMessage');

    let preparedApplication = null;

    function isUnder18() {
        const age = Number(ageInput.value);
        return ageInput.value !== '' && Number.isFinite(age) && age < 18;
    }

    function updateGuardianSection() {
        const required = isUnder18();
        guardianSection.hidden = !required;
        guardianName.required = required;
        guardianPhone.required = required;
        guardianConsent.required = required;

        if (!required) {
            guardianName.value = '';
            guardianPhone.value = '';
            guardianConsent.checked = false;
        }
    }

    function updateCharacterCounts() {
        document.querySelectorAll('[data-count-for]').forEach(counter => {
            const field = document.getElementById(counter.dataset.countFor);
            if (!field) return;

            const maximum = field.maxLength;
            const minimum = field.minLength > 0 ? ` (minimum ${field.minLength})` : '';
            counter.textContent = `${field.value.length} / ${maximum}${minimum}`;
        });
    }

    function valueOf(name) {
        const element = form.elements.namedItem(name);
        return element ? element.value.trim() : '';
    }

    function checkedOf(name) {
        const element = form.elements.namedItem(name);
        return Boolean(element && element.checked);
    }

    function makeApplicationId() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        return `mgy-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
    }

    function buildApplicationData() {
        const age = Number(valueOf('age'));
        const under18 = age < 18;

        return {
            schemaVersion: '1.0',
            applicationId: makeApplicationId(),
            applicationType: 'course-application',
            organization: 'Malawian Genius Youth (MGY)',
            status: 'prepared-locally',
            preparedAt: new Date().toISOString(),

            course: {
                id: valueOf('courseId') || null,
                name: valueOf('courseName'),
                code: valueOf('courseCode') || null,
                preferredLearningMode: valueOf('learningMode')
            },

            applicant: {
                fullName: valueOf('fullName'),
                email: valueOf('email').toLowerCase(),
                age,
                phone: {
                    countryCode: valueOf('countryCode'),
                    number: valueOf('phoneNumber')
                },
                location: {
                    districtOrCity: valueOf('district') || null,
                    country: valueOf('country')
                },
                education: {
                    highestLevel: valueOf('educationLevel'),
                    institution: valueOf('institution') || null
                },
                guardian: under18 ? {
                    fullName: valueOf('guardianName'),
                    phone: valueOf('guardianPhone'),
                    permissionConfirmed: checkedOf('guardianConsent')
                } : null
            },

            application: {
                motivation: valueOf('motivation'),
                goals: valueOf('goals') || null,
                relevantExperience: valueOf('experience') || null,
                availability: {
                    hoursPerWeek: valueOf('hoursPerWeek') || null,
                    device: valueOf('deviceAccess') || null,
                    internetAccess: valueOf('internetAccess') || null,
                    preferredContactMethod: valueOf('contactPreference')
                }
            },

            agreements: {
                rulesAndRegulationsAccepted: checkedOf('agreeRules'),
                courseFeesAndPenaltiesAccepted: checkedOf('agreeFees'),
                informationConfirmedAccurate: checkedOf('confirmTruth'),
                contactForApplicationAccepted: checkedOf('agreeContact'),
                parentOrGuardianPermissionConfirmed: under18 ? checkedOf('guardianConsent') : null
            }
        };
    }

    function showFormMessage(message, type = '') {
        formMessage.textContent = message;
        formMessage.className = `form-message ${type}`.trim();
    }

    function showResultMessage(message, type = '') {
        resultMessage.textContent = message;
        resultMessage.className = `form-message ${type}`.trim();
    }

    
async function prepareApplication(event) {
    event.preventDefault();
    updateGuardianSection();

    if (!form.reportValidity()) {
        showFormMessage(
            'Please complete the required fields and agreements.',
            'error'
        );

        const firstInvalid = form.querySelector(':invalid');
        if (firstInvalid) firstInvalid.focus();
        return;
    }

    try {
        preparedApplication = buildApplicationData();

        const json = JSON.stringify(preparedApplication, null, 2);
        jsonOutput.value = json;

        const resp = await fetch(
            '/course-application',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: json
            }
        );

        if (!resp.ok) {
            throw new Error(`Server responded with status ${resp.status}`);
        }

        jsonResult.hidden = false;

        showFormMessage(
            'Your application has been prepared and successfully sent to MGY.',
            'success'
        );

        showResultMessage('You can copy or download this JSON.');

        jsonResult.scrollIntoView({
            behavior: 'smooth',
            block: 'start'
        });

        window.dispatchEvent(
            new CustomEvent('mgy:application-ready', {
                detail: preparedApplication
            })
        );

    } catch (error) {
        console.error('Application submission failed:', error);

        showFormMessage(
            'Unable to submit your application. Please try again.',
            'error'
        );
    }
}


    async function copyJson() {
        if (!preparedApplication) return;
        const json = JSON.stringify(preparedApplication, null, 2);

        try {
            await navigator.clipboard.writeText(json);
            showResultMessage('JSON copied to clipboard.', 'success');
        } catch (error) {
            jsonOutput.focus();
            jsonOutput.select();
            const copied = document.execCommand('copy');
            showResultMessage(
                copied ? 'JSON copied to clipboard.' : 'Copy was blocked by the browser. Select the JSON and copy it manually.',
                copied ? 'success' : 'error'
            );
        }
    }

    function downloadJson() {
        if (!preparedApplication) return;

        const json = JSON.stringify(preparedApplication, null, 2);
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const courseSlug = (preparedApplication.course.name || 'course')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'course';

        const link = document.createElement('a');
        link.href = url;
        link.download = `mgy-${courseSlug}-application-${preparedApplication.applicationId}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showResultMessage('JSON file download started.', 'success');
    }

    function setCourse(course) {
        if (!course || typeof course !== 'object') return;
        const name = document.getElementById('courseName');
        const id = document.getElementById('courseId');
        const code = document.getElementById('courseCode');

        if (typeof course.name === 'string') name.value = course.name;
        if (typeof course.id === 'string' || typeof course.id === 'number') id.value = String(course.id);
        if (typeof course.code === 'string') code.value = course.code;
    }

    function loadCourseFromUrl() {
        const params = new URLSearchParams(window.location.search);
        setCourse({
            id: params.get('courseId') || '',
            name: params.get('course') || params.get('courseName') || '',
            code: params.get('courseCode') || ''
        });
    }

    ageInput.addEventListener('input', updateGuardianSection);
    form.querySelectorAll('[data-count-for]').forEach(counter => {
        const field = document.getElementById(counter.dataset.countFor);
        if (field) field.addEventListener('input', updateCharacterCounts);
    });

    form.addEventListener('submit', prepareApplication);
    form.addEventListener('reset', () => {
        window.setTimeout(() => {
            preparedApplication = null;
            jsonResult.hidden = true;
            jsonOutput.value = '';
            showFormMessage('');
            showResultMessage('');
            updateGuardianSection();
            updateCharacterCounts();
        }, 0);
    });

    document.getElementById('copyJsonButton').addEventListener('click', copyJson);
    document.getElementById('downloadJsonButton').addEventListener('click', downloadJson);

    loadCourseFromUrl();
    updateGuardianSection();
    updateCharacterCounts();

    // Public interface for the main MGY app to prefill a selected course or read the object.
    window.MGYCourseApplication = {
        setCourse,
        getData: () => preparedApplication,
        toJSON: () => preparedApplication ? JSON.stringify(preparedApplication, null, 2) : null
    };
})();
